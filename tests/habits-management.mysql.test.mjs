import "./helpers/register-typescript.mjs";
import "dotenv/config";
import { sameOriginHeaders, testOrigin } from "./helpers/mutation-request.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

test("Habit API on local MySQL", {
    skip: process.env.LIFEOS_TEST_MYSQL_GOALS_HABITS !== "1", timeout: 60000,
}, async (t) => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    assert.notEqual(process.env.NODE_ENV, "production");
    assert.ok(url.protocol === "mysql:" && url.hostname === "localhost" && (url.port || "3306") === "3306" &&
        url.pathname === "/lifeos" && !url.search && !url.hash);
    for (const { address } of await lookup("localhost", { all: true })) assert.ok(["127.0.0.1", "::1"].includes(address));

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { databaseAdapterOptions } = await import("../src/lib/server/database-config.ts");
    const db = new PrismaClient({ adapter: new PrismaMariaDb(databaseAdapterOptions()) });
    const users = [];
    const boundary = { db, session: null };
    const key = Symbol.for("lifeos.habits.mysql");
    const ref = 'globalThis[Symbol.for("lifeos.habits.mysql")]';
    globalThis[key] = boundary;
    const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
        const mock = specifier === "@/lib/auth" ? `export const auth={api:{getSession:()=>${ref}.session}};`
            : specifier === "@/lib/prisma" ? `export const prisma=${ref}.db;` : null;
        if (mock) return { url: "data:text/javascript," + encodeURIComponent(mock), shortCircuit: true };
        if (specifier.startsWith("@/")) return nextResolve(new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url).href, context);
        return nextResolve(specifier, context);
    } });
    t.after(async () => {
        hooks.deregister();
        delete globalThis[key];
        try {
            for (const user of users) {
                await db.user.deleteMany({ where: user });
                assert.equal(await db.goal.count({ where: { userId: user.id } }), 0);
                assert.equal(await db.habit.count({ where: { userId: user.id } }), 0);
            }
        } finally { await db.$disconnect(); }
    });
    for (const name of ["Habit fixture owner", "Other habit fixture owner"]) {
        const id = "habits-management-" + randomUUID();
        const email = id + "@example.invalid";
        await db.user.create({ data: { id, email, name } });
        users.push({ id, email });
    }
    const [owner, foreign] = users.map(({ id }) => id);
    const session = (id) => { boundary.session = id ? { user: { id } } : null; };

    const root = "../src/app/api/goals-habits/habits";
    const collection = await import(root + "/route.ts");
    const item = await import(root + "/[id]/route.ts");
    const lifecycle = await import(root + "/[id]/lifecycle/route.ts");
    const { createHabit, updateHabit, changeHabitLifecycle, readHabit } = await import("../src/features/goals-habits/server/habit-service.ts");
    const { habitCreateSchema, habitUpdateSchema } = await import("../src/features/goals-habits/schemas/foundation-schema.ts");
    const { calendarStorageDate, nextMonday, viewerCalendarDate } = await import("../src/features/goals-habits/utils/calendar.ts");
    const { habitPeriodDto } = await import("../src/features/goals-habits/server/foundation-dto.ts");
    const base = testOrigin + "/api/goals-habits/habits";
    const request = (route, method, id, body, query = "", headers = sameOriginHeaders()) => {
        const target = new URL(base + (id ? "/" + id : "") + query);
        if (!target.searchParams.has("timeZone")) target.searchParams.set("timeZone", "UTC");
        return route[method](new Request(target, {
            method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        }), id ? { params: Promise.resolve({ id }) } : undefined);
    };
    const check = async (response, expected = 200) => {
        const result = await response;
        const body = await result.json();
        assert.equal(result.status, expected, JSON.stringify(body));
        assert.equal(result.headers.get("Cache-Control"), "private, no-store");
        return body;
    };
    const daily = { frequencyType: "DAILY" };
    const selected = { frequencyType: "SELECTED_DAYS", selectedWeekdays: [7, 1] };
    const weekly = (weeklyTarget) => ({ frequencyType: "WEEKLY_TARGET", weeklyTarget });
    const saturday = "2026-11-07";
    const monday = "2026-11-09";
    const zone = "Asia/Kolkata";
    const localQuery = "?timeZone=" + encodeURIComponent(zone);
    const create = (fields, date = saturday) => createHabit(db, owner, date, habitCreateSchema.parse(fields));
    const patch = (habit, fields, date = saturday) => updateHabit(db, owner, habit.id, date,
        habitUpdateSchema.parse({ expectedVersion: habit.version, ...fields }));
    const act = (habit, action, date = saturday) => changeHabitLifecycle(db, owner, habit.id, date, habit.version, action);
    const periods = async (habit) => (await db.habitPeriod.findMany({ where: { habitId: habit.id },
        orderBy: [{ effectiveFrom: "asc" }, { id: "asc" }] })).map(habitPeriodDto);
    const goal = await db.goal.create({ data: { userId: owner, title: "Completed fixture goal", trackingType: "OUTCOME", status: "COMPLETED" } });
    const foreignGoal = await db.goal.create({ data: { userId: foreign, title: "Other fixture goal", trackingType: "OUTCOME" } });

    await t.test("authentication, origin, strict schemas, timezone and foreign ownership", async () => {
        const input = { name: "A daily fixture", schedule: daily };
        for (const [route, method, id] of [[collection, "GET"], [collection, "POST"], [item, "GET", "missing"],
            [item, "PATCH", "missing"], [item, "DELETE", "missing"], [lifecycle, "PUT", "missing"]]) {
            await check(request(route, method, id, method === "GET" ? undefined : input), 401);
        }
        session(owner);
        await check(request(collection, "POST", null, input, "", sameOriginHeaders({ Origin: "https://foreign.invalid" })), 403);
        for (const invalid of [
            { ...input, userId: foreign }, { ...input, schedule: { ...daily, lifecycleState: "PAUSED" } },
            { ...input, schedule: { ...selected, selectedWeekdays: [1, 1] } },
            { ...input, schedule: { ...selected, selectedWeekdays: [] } },
            { ...input, schedule: { ...selected, selectedWeekdays: [8] } },
            { ...input, schedule: weekly(8) }, { ...input, schedule: weekly(1.5) },
            { ...input, schedule: { ...daily, weeklyTarget: 3 } },
        ]) await check(request(collection, "POST", null, invalid), 400);
        await check(request(collection, "GET", null, undefined, "?timeZone=Invalid%2FZone"), 400);
        await check(request(collection, "GET", null, undefined, "?userId=" + foreign), 400);
        const rejectedGoal = await check(request(collection, "POST", null, { ...input, goalId: foreignGoal.id }), 404);
        assert.deepEqual(rejectedGoal, await check(request(collection, "POST", null, { ...input, goalId: "missing" }), 404));
        const habit = (await check(request(collection, "POST", null, input, localQuery), 201)).habit;
        assert.equal(habit.current.effectiveFrom, viewerCalendarDate(zone));
        assert.equal(habit.linkedGoal, null);
        assert.equal("userId" in habit, false);
        session(foreign);
        const absent = await check(request(item, "GET", "missing"), 404);
        assert.deepEqual(await check(request(item, "GET", habit.id), 404), absent);
        assert.deepEqual(await check(request(item, "PATCH", habit.id, { expectedVersion: 0, name: "Wrong owner" }), 404), absent);
        assert.deepEqual(await check(request(lifecycle, "PUT", habit.id, { expectedVersion: 0, action: "PAUSE" }), 404), absent);
        assert.deepEqual(await check(request(item, "DELETE", habit.id, { expectedVersion: 0, confirmDelete: true }), 404), absent);
        assert.deepEqual((await check(request(collection, "GET", null, undefined, "?view=ALL"))).habits, []);
        session(owner);
    });

    await t.test("create all frequency types and link or unlink an owned goal regardless of goal status", async () => {
        for (const schedule of [daily, selected, weekly(7)]) {
            const habit = (await check(request(collection, "POST", null, {
                name: schedule.frequencyType, schedule, goalId: goal.id,
            }), 201)).habit;
            assert.deepEqual(habit.linkedGoal, { id: goal.id, title: goal.title });
            assert.equal(habit.current.frequencyType, schedule.frequencyType);
            assert.equal(habit.current.lifecycleState, "ACTIVE");
            assert.equal(habit.current.weeklyTarget, schedule.weeklyTarget ?? null);
            assert.deepEqual(habit.current.selectedWeekdays, schedule === selected ? [1, 7] : []);
            const fresh = (await check(request(item, "PATCH", habit.id, {
                expectedVersion: habit.version, name: "Edited " + habit.name, category: "PERSONAL", description: "Saved", goalId: null,
            }))).habit;
            assert.equal(fresh.name, "Edited " + habit.name);
            assert.equal(fresh.category, "PERSONAL");
            assert.equal(fresh.description, "Saved");
            assert.equal(fresh.goalId, null);
            assert.equal(fresh.current.id, habit.current.id);
            await check(request(item, "PATCH", habit.id, { expectedVersion: habit.version, name: "Stale" }), 409);
            await check(request(item, "PATCH", habit.id, { expectedVersion: fresh.version, name: "Rolled back", goalId: foreignGoal.id }), 404);
            const read = (await check(request(item, "GET", habit.id))).habit;
            assert.equal(read.name, fresh.name);
            assert.equal(read.version, fresh.version);
        }
    });

    await t.test("immediate schedule edits retain historical configurations and same-day completions", async () => {
        const original = await create({ name: "Day editing fixture", schedule: daily }, "2026-11-06");
        const completion = await db.habitCompletion.create({ data: { habitId: original.id, completedOn: calendarStorageDate(saturday) } });
        let habit = await patch(original, { schedule: selected });
        assert.equal(habit.current.effectiveFrom, saturday);
        assert.deepEqual(habit.current.selectedWeekdays, [1, 7]);
        const superseded = habit.current.id;
        habit = await patch(habit, { schedule: { frequencyType: "SELECTED_DAYS", selectedWeekdays: [3] } });
        habit = await patch(habit, { schedule: daily });
        assert.equal(habit.current.frequencyType, "DAILY");
        const stored = await periods(habit);
        assert.equal(stored.find(({ id }) => id === original.current.id).effectiveTo, saturday);
        const snapshot = stored.find(({ id }) => id === superseded);
        assert.equal(snapshot.effectiveFrom, snapshot.effectiveTo);
        assert.deepEqual(snapshot.selectedWeekdays, [1, 7]);
        assert.equal(stored.filter((row) => row.effectiveFrom === saturday && row.effectiveTo === saturday).length, 2);
        assert.deepEqual(await db.habitCompletion.findMany({ where: { habitId: habit.id } }), [completion]);
    });

    await t.test("weekly changes replace pending snapshots and preserve the current week", async () => {
        const initial = await create({ name: "Weekly editing fixture", schedule: weekly(3) });
        const first = await patch(initial, { schedule: weekly(5) });
        assert.equal(first.current.weeklyTarget, 3);
        assert.equal(first.current.effectiveTo, monday);
        assert.equal(first.pending.effectiveFrom, monday);
        const replaced = await patch(first, { schedule: weekly(2) });
        assert.equal(replaced.pending.weeklyTarget, 2);
        const renamed = await patch(replaced, { name: "Preserve pending target" });
        assert.equal(renamed.pending.id, replaced.pending.id);
        const stored = await periods(renamed);
        const cancelled = stored.find(({ id }) => id === first.pending.id);
        assert.equal(cancelled.effectiveFrom, cancelled.effectiveTo);
        assert.equal(cancelled.weeklyTarget, 5);
        const effective = await readHabit(db, owner, renamed.id, monday);
        assert.equal(effective.current.weeklyTarget, 2);
        assert.equal(effective.pending, null);
        const afterMondayChange = await patch(effective, { schedule: weekly(6) }, monday);
        assert.equal(afterMondayChange.pending.effectiveFrom, nextMonday(monday));
        assert.equal(afterMondayChange.current.weeklyTarget, 2);
    });

    await t.test("pause and resume carry the pending target and preserve completions", async () => {
        let habit = await create({ name: "Pause fixture", schedule: weekly(4) });
        const completion = await db.habitCompletion.create({ data: { habitId: habit.id, completedOn: calendarStorageDate(saturday) } });
        habit = await patch(habit, { schedule: weekly(2) });
        habit = await act(habit, "PAUSE");
        assert.equal(habit.current.lifecycleState, "PAUSED");
        assert.equal(habit.pending.lifecycleState, "PAUSED");
        assert.equal((await readHabit(db, owner, habit.id, monday)).current.lifecycleState, "PAUSED");
        habit = await act(habit, "RESUME");
        assert.equal(habit.current.lifecycleState, "ACTIVE");
        assert.equal(habit.pending.lifecycleState, "ACTIVE");
        assert.equal(habit.pending.weeklyTarget, 2);
        assert.deepEqual(await db.habitCompletion.findMany({ where: { habitId: habit.id } }), [completion]);
    });

    await t.test("archive and restore carry prior active or paused state into future configurations", async () => {
        for (const prior of ["ACTIVE", "PAUSED"]) {
            let habit = await create({ name: "Archive fixture " + prior, schedule: weekly(4) });
            if (prior === "PAUSED") habit = await act(habit, "PAUSE");
            habit = await patch(habit, { schedule: weekly(2) });
            habit = await act(habit, "ARCHIVE");
            assert.equal(habit.current.lifecycleState, "ARCHIVED");
            assert.equal(habit.pending.lifecycleState, "ARCHIVED");
            assert.equal(habit.pending.restoreState, prior);
            await assert.rejects(act(habit, "RESUME"), { code: "INVALID_LIFECYCLE" });
            habit = await act(habit, "RESTORE");
            assert.equal(habit.current.lifecycleState, prior);
            assert.equal(habit.pending.lifecycleState, prior);
            assert.equal(habit.pending.weeklyTarget, 2);
            habit = await act(habit, "ARCHIVE", "2026-11-08");
            assert.equal((await readHabit(db, owner, habit.id, monday)).current.lifecycleState, "ARCHIVED");
            habit = await act(habit, "RESTORE", "2026-11-10");
            assert.equal(habit.current.lifecycleState, prior);
            assert.equal(habit.current.weeklyTarget, 2);
            assert.equal((await readHabit(db, owner, habit.id, monday)).current.lifecycleState, "ARCHIVED");
        }
    });

    await t.test("frequency switches and requests for the current target cancel pending changes", async () => {
        let habit = await create({ name: "Frequency fixture", schedule: weekly(4) });
        habit = await patch(habit, { schedule: weekly(6) });
        const targetSnapshot = habit.pending.id;
        habit = await patch(habit, { schedule: weekly(4) });
        assert.equal(habit.pending, null);
        assert.equal(habit.current.weeklyTarget, 4);
        habit = await patch(habit, { schedule: weekly(5) });
        const switchSnapshot = habit.pending.id;
        habit = await act(habit, "PAUSE");
        habit = await patch(habit, { schedule: selected });
        assert.equal(habit.current.lifecycleState, "PAUSED");
        assert.equal(habit.pending, null);
        assert.equal((await readHabit(db, owner, habit.id, monday)).current.frequencyType, "SELECTED_DAYS");
        const stored = await periods(habit);
        for (const id of [targetSnapshot, switchSnapshot]) {
            const row = stored.find((period) => period.id === id);
            assert.equal(row.effectiveFrom, row.effectiveTo);
        }
    });

    await t.test("owner-scoped lifecycle filters and deterministic page boundaries", async () => {
        const dailyHabit = (await check(request(collection, "POST", null, { name: "Filter fixture", schedule: daily } ), 201)).habit;
        const paused = (await check(request(lifecycle, "PUT", dailyHabit.id, { expectedVersion: dailyHabit.version, action: "PAUSE" }))).habit;
        const pausedList = (await check(request(collection, "GET", null, undefined, "?view=PAUSED"))).habits;
        assert.ok(pausedList.some(({ id }) => id === paused.id));
        const activeList = (await check(request(collection, "GET", null, undefined, ""))).habits;
        assert.ok(activeList.every(({ current }) => current?.lifecycleState === "ACTIVE"));
        assert.ok(!activeList.some(({ id }) => id === paused.id));
        const archived = (await check(request(lifecycle, "PUT", paused.id, { expectedVersion: paused.version, action: "ARCHIVE" }))).habit;
        assert.equal(archived.current.restoreState, "PAUSED");
        const archivedList = (await check(request(collection, "GET", null, undefined, "?view=ARCHIVED"))).habits;
        assert.ok(archivedList.some(({ id }) => id === archived.id));
        const page = await check(request(collection, "GET", null, undefined, "?view=ALL&limit=2"));
        const next = await check(request(collection, "GET", null, undefined, "?view=ALL&limit=2&offset=2"));
        assert.equal(page.hasMore, true);
        assert.equal(new Set([...page.habits, ...next.habits].map(({ id }) => id)).size, 4);
    });

    await t.test("competing mutations have one winner and date conflicts roll back the write", async () => {
        const habit = await create({ name: "Concurrent fixture", schedule: weekly(4) });
        const results = await Promise.allSettled([
            patch(habit, { schedule: weekly(3) }),
            act(habit, "ARCHIVE"),
        ]);
        assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
        assert.equal(results.find((result) => result.status === "rejected").reason.code, "CONCURRENT_MODIFICATION");
        const saved = await readHabit(db, owner, habit.id, saturday);
        assert.equal(saved.version, habit.version + 1);
        const moved = await patch(saved, { schedule: selected }, "2026-11-08");
        const before = await periods(moved);
        await assert.rejects(patch(moved, { name: "Must roll back", schedule: daily }), { code: "HABIT_DATE_CONFLICT" });
        assert.deepEqual(await periods(moved), before);
        const after = await readHabit(db, owner, habit.id, "2026-11-08");
        assert.equal(after.version, moved.version);
        assert.equal(after.name, moved.name);
    });

    await t.test("a failed period insertion rolls back interval closures, metadata and version", async () => {
        const habit = await create({ name: "Atomic write fixture", schedule: weekly(3) });
        const before = await periods(habit);
        const failingWriter = {
            $transaction: (run, options) => db.$transaction((tx) => run({
                habit: tx.habit,
                habitPeriod: {
                    findMany: (query) => tx.habitPeriod.findMany(query),
                    updateMany: (query) => tx.habitPeriod.updateMany(query),
                    createMany: () => { throw new Error("Fixture period insertion failed"); },
                },
            }), options),
        };
        const input = habitUpdateSchema.parse({ expectedVersion: habit.version, name: "Rolled back", schedule: weekly(5) });
        await assert.rejects(updateHabit(failingWriter, owner, habit.id, saturday, input), /Fixture period insertion failed/);
        assert.deepEqual(await periods(habit), before);
        assert.deepEqual(await readHabit(db, owner, habit.id, saturday), habit);
    });

    await t.test("goal lifecycle is independent and confirmed habit deletion cascades only to habit records", async () => {
        const date = viewerCalendarDate("UTC");
        const habit = await create({ name: "Delete fixture", schedule: daily, goalId: goal.id }, date);
        const completion = await db.habitCompletion.create({ data: { habitId: habit.id, completedOn: calendarStorageDate(date) } });
        await db.goal.update({ where: { id: goal.id }, data: { status: "CANCELLED" } });
        const sameHabit = await readHabit(db, owner, habit.id, date);
        assert.equal(sameHabit.current.lifecycleState, "ACTIVE");
        assert.equal(sameHabit.goalId, goal.id);
        await check(request(item, "DELETE", habit.id, { expectedVersion: habit.version, confirmDelete: false }), 400);
        await check(request(item, "DELETE", habit.id, { expectedVersion: habit.version + 1, confirmDelete: true }), 409);
        assert.ok(await db.habitCompletion.findUnique({ where: { id: completion.id } }));
        await check(request(item, "DELETE", habit.id, { expectedVersion: habit.version, confirmDelete: true }));
        assert.equal(await db.habit.count({ where: { id: habit.id } }), 0);
        assert.equal(await db.habitPeriod.count({ where: { habitId: habit.id } }), 0);
        assert.equal(await db.habitCompletion.count({ where: { habitId: habit.id } }), 0);
        assert.equal((await db.goal.findUnique({ where: { id: goal.id } })).status, "CANCELLED");
    });
});
