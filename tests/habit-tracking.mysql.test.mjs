import "./helpers/register-typescript.mjs";
import "dotenv/config";
import { sameOriginHeaders, testOrigin } from "./helpers/mutation-request.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

test("Habit tracking on local MySQL", {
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
    const key = Symbol.for("lifeos.habit-tracking.mysql");
    const ref = 'globalThis[Symbol.for("lifeos.habit-tracking.mysql")]';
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
        const id = "habit-tracking-" + randomUUID();
        const email = id + "@example.invalid";
        await db.user.create({ data: { id, email, name } });
        users.push({ id, email });
    }
    const [owner, foreign] = users.map(({ id }) => id);
    const session = (id) => { boundary.session = id ? { user: { id } } : null; };


    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-05T20:00:00Z") });
    const root = "../src/app/api/goals-habits/habits";
    const collection = await import(root + "/route.ts");
    const calendar = await import(root + "/[id]/calendar/route.ts");
    const completion = await import(root + "/[id]/completions/[date]/route.ts");
    const todayRoute = await import(root + "/today/route.ts");
    const weekRoute = await import(root + "/week/route.ts");
    const { calendarStorageDate } = await import("../src/features/goals-habits/utils/calendar.ts");
    const { changeHabitLifecycle } = await import("../src/features/goals-habits/server/habit-service.ts");
    const { readHabitCalendar, setHabitCompletion } = await import("../src/features/goals-habits/server/habit-tracking-service.ts");

    const localDate = "2026-11-06";
    const zone = "Asia/Kolkata";
    const base = testOrigin + "/api/goals-habits/habits";
    const create = (name, period = {}, dates = [], ownerId = owner) => db.habit.create({ data: {
        name, userId: ownerId, periods: { create: { effectiveFrom: calendarStorageDate("2026-10-25"),
            lifecycleState: "ACTIVE", frequencyType: "DAILY", ...period } },
        completions: { create: dates.map((date) => ({ completedOn: calendarStorageDate(date) })) },
    } });
    const invoke = (route, method, path, params, body, headers = sameOriginHeaders()) =>
        route[method](new Request(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
            params ? { params: Promise.resolve(params) } : undefined);
    const write = (id, date, { method = "PUT", confirmed = false, timeZone = zone, headers } = {}) =>
        invoke(completion, method, "/" + id + "/completions/" + date, { id, date }, { timeZone, confirmBackdate: confirmed }, headers);
    const month = (id, value = "2026-11", timeZone = zone) =>
        invoke(calendar, "GET", "/" + id + "/calendar?" + new URLSearchParams({ month: value, timeZone }), { id });
    const check = async (pending, status = 200) => {
        const result = await pending;
        const body = await result.json();
        assert.equal(result.status, status, JSON.stringify(body));
        assert.equal(result.headers.get("Cache-Control"), "private, no-store");
        return body;
    };
    const readVersion = async (id) => (await db.habit.findUniqueOrThrow({ where: { id } })).version;
    const count = (id) => db.habitCompletion.count({ where: { habitId: id } });

    await t.test("weekly matrix is owner scoped and resolves cross-month dates and quota using existing tracking rules", async () => {
        const week = (search = "?timeZone=Asia%2FKolkata") => invoke(weekRoute, "GET", "/week" + search);
        session(null);
        await check(week(), 401);
        session(owner);
        await check(week(""), 400);
        await check(week("?timeZone=UTC&offset=-1"), 400);
        t.mock.timers.setTime(new Date("2026-10-31T20:00:00Z").getTime());
        try {
            const weekly = await create("Weekly matrix", { frequencyType: "WEEKLY_TARGET", weeklyTarget: 1 }, ["2026-10-31"]);
            const selected = await create("Selected matrix", { frequencyType: "SELECTED_DAYS", selectedWeekdays: 1 });
            await create("Paused matrix", { lifecycleState: "PAUSED" });
            await create("Foreign matrix", {}, [], foreign);
            const data = await check(week());
            assert.equal(data.today, "2026-11-01");
            assert.deepEqual(data.dates, ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"]);
            assert.deepEqual(data.habits.map(({ id }) => id), [selected.id, weekly.id]);
            assert.equal(data.habits[0].days[0].action, "COMPLETE");
            assert.equal(data.habits[0].days[1].state, "UNSCHEDULED");
            assert.equal(data.habits[1].days[5].action, "UNDO");
            assert.equal(data.habits[1].days[6].quotaReached, true);
            assert.equal(data.habits[1].targetAchieved, true);
            assert.deepEqual((await check(week("?timeZone=Asia%2FKolkata&offset=20"))).habits, []);
        } finally {
            t.mock.timers.setTime(new Date("2026-11-05T20:00:00Z").getTime());
        }
    });

    await t.test("browser management requires a valid timezone and headerless reads retain UTC", async () => {
        session(owner);
        const management = { name: "Browser preflight", schedule: { frequencyType: "DAILY" } };
        await check(invoke(collection, "GET", ""), 400);
        await check(invoke(collection, "POST", "", undefined, management), 400);
        await check(invoke(collection, "GET", "?timeZone=+05%3A30"), 400);
        await check(invoke(collection, "GET", "", undefined, undefined, {}));
        const created = await check(invoke(collection, "POST", "?timeZone=Asia%2FKolkata", undefined, management), 201);
        assert.equal(created.habit.current.effectiveFrom, localDate);
        const utc = await check(invoke(collection, "GET", "", undefined, undefined, {}));
        assert.ok(!utc.habits.some(({ id }) => id === created.habit.id));
    });

    await t.test("auth, origin, strict inputs and indistinguishable owner failures", async () => {
        const habit = await create("Access fixture");
        session(null);
        await check(month(habit.id), 401);
        await check(write(habit.id, localDate), 401);
        await check(write(habit.id, localDate, { method: "DELETE" }), 401);
        await check(invoke(todayRoute, "GET", "/today?timeZone=UTC"), 401);
        session(owner);
        await check(write(habit.id, localDate, { headers: sameOriginHeaders({ Origin: "https://foreign.invalid" }) }), 403);
        await check(write(habit.id, "2026-02-30"), 400);
        await check(write(habit.id, localDate, { timeZone: "Not/AZone" }), 400);
        await check(invoke(completion, "PUT", "/" + habit.id, { id: habit.id, date: localDate }, { timeZone: zone, userId: foreign }), 400);
        await check(month(habit.id, "2026-13"), 400);
        await check(invoke(calendar, "GET", "/calendar?month=2026-11", { id: habit.id }), 400);
        await check(invoke(todayRoute, "GET", "/today"), 400);
        session(foreign);
        assert.deepEqual(await check(month(habit.id), 404), await check(month("missing"), 404));
        assert.deepEqual(await check(write(habit.id, localDate), 404), await check(write("missing", localDate), 404));
        await check(write(habit.id, localDate, { method: "DELETE" }), 404);
        session(owner);
    });

    await t.test("parallel duplicate completion and duplicate undo are idempotent", async () => {
        const habit = await create("Daily fixture");
        const two = await Promise.all([check(write(habit.id, localDate)), check(write(habit.id, localDate))]);
        assert.deepEqual(two[0], two[1]);
        assert.equal(two[0].version, 1);
        assert.equal(await count(habit.id), 1);
        const undone = await check(write(habit.id, localDate, { method: "DELETE" }));
        assert.deepEqual(await check(write(habit.id, localDate, { method: "DELETE" })), undone);
        assert.equal(undone.version, 2);
        assert.equal(await count(habit.id), 0);
    });

    await t.test("only today and the preceding seven calendar dates can change", async () => {
        const habit = await create("Correction window fixture");
        const rejected = await check(write(habit.id, localDate, { timeZone: "UTC" }), 400);
        assert.equal(rejected.error, "OUTSIDE_CORRECTION_WINDOW");
        for (const date of ["2026-10-29", "2026-11-07"]) await check(write(habit.id, date, { confirmed: true }), 400);
        assert.equal((await check(write(habit.id, "2026-10-30"), 400)).error, "CONFIRM_BACKDATE");
        await check(write(habit.id, "2026-10-30", { confirmed: true }));
        assert.equal((await check(write(habit.id, "2026-10-30", { method: "DELETE" }), 400)).error, "CONFIRM_BACKDATE");
        await check(write(habit.id, "2026-10-30", { method: "DELETE", confirmed: true }));
        assert.equal(await count(habit.id), 0);
    });

    await t.test("concurrent weekly dates serialize quota and undo restores capacity", async () => {
        const habit = await create("Weekly fixture", { frequencyType: "WEEKLY_TARGET", weeklyTarget: 1 });
        const dates = ["2026-11-04", "2026-11-05"];
        const results = await Promise.all(dates.map((date) => write(habit.id, date, { confirmed: true })));
        assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
        const loser = results.findIndex(({ status }) => status === 409);
        assert.equal((await results[loser].json()).error, "WEEKLY_TARGET_REACHED");
        assert.equal(await count(habit.id), 1);
        assert.equal(await readVersion(habit.id), 1);
        await check(write(habit.id, dates[1 - loser], { method: "DELETE", confirmed: true }));
        await check(write(habit.id, dates[loser], { confirmed: true }));
        assert.equal(await count(habit.id), 1);
        assert.equal(await readVersion(habit.id), 3);
    });

    await t.test("completion and same-day pause share the parent lock", async () => {
        const habit = await create("Schedule race", { frequencyType: "WEEKLY_TARGET", weeklyTarget: 1 });
        const [completionResult, pauseResult] = await Promise.allSettled([
            setHabitCompletion(db, owner, habit.id, localDate, localDate, true, false),
            changeHabitLifecycle(db, owner, habit.id, localDate, habit.version, "PAUSE"),
        ]);
        assert.equal(await readVersion(habit.id), 1);
        if (completionResult.status === "fulfilled") {
            assert.equal(pauseResult.status, "rejected");
            assert.equal(pauseResult.reason.code, "CONCURRENT_MODIFICATION");
            assert.equal(await count(habit.id), 1);
        } else {
            assert.equal(pauseResult.status, "fulfilled");
            assert.equal(completionResult.reason.code, "NOT_SCHEDULED");
            assert.equal(await count(habit.id), 0);
        }
    });

    await t.test("calendar is month-scoped but uses cross-month quota and preserves actual history", async () => {
        const weekly = await create("Cross-month fixture", { frequencyType: "WEEKLY_TARGET", weeklyTarget: 1 }, ["2026-11-01"]);
        const october = await check(month(weekly.id, "2026-10"));
        assert.equal(october.days.length, 31);
        assert.ok(october.days.every(({ date }) => date.startsWith("2026-10")));
        assert.equal(october.days.find(({ date }) => date === "2026-10-31").quotaReached, true);
        assert.equal((await check(month(weekly.id))).days[0].state, "COMPLETED");
        const selected = await create("Selected fixture", { frequencyType: "SELECTED_DAYS", selectedWeekdays: 16 });
        assert.equal((await check(write(selected.id, "2026-11-05", { confirmed: true }), 400)).error, "NOT_SCHEDULED");
        await check(write(selected.id, localDate));
        const row = await db.habitCompletion.findFirstOrThrow({ where: { habitId: selected.id } });
        await changeHabitLifecycle(db, owner, selected.id, localDate, 1, "PAUSE");
        await changeHabitLifecycle(db, owner, selected.id, localDate, 2, "ARCHIVE");
        const archived = await check(month(selected.id));
        assert.equal(archived.days[5].state, "COMPLETED");
        assert.equal(archived.days[5].action, "UNDO");
        assert.equal((await db.habitCompletion.findFirstOrThrow({ where: { habitId: selected.id } })).id, row.id);
        await check(write(selected.id, localDate, { method: "DELETE" }));
        assert.equal((await check(month(selected.id))).days[5].state, "ARCHIVED");
        assert.equal((await check(write(selected.id, localDate), 400)).error, "NOT_SCHEDULED");
        const paused = await create("Paused fixture", { lifecycleState: "PAUSED" });
        assert.equal((await check(month(paused.id))).days[5].state, "PAUSED");
        assert.equal((await check(write(paused.id, localDate), 400)).error, "NOT_SCHEDULED");
        const oldMonth = await readHabitCalendar(db, owner, weekly.id, "9999-12", localDate);
        assert.equal(oldMonth.days.length, 31);
    });

    await t.test("Today's Habits keeps completed entries and excludes achieved quotas from pending", async () => {
        const weekly = { frequencyType: "WEEKLY_TARGET", weeklyTarget: 1 };
        const done = await create("Done today", weekly, [localDate]);
        const earlier = await create("Done earlier", weekly, ["2026-11-04"]);
        const pending = await create("Still pending", weekly);
        const paused = await create("Today paused", { lifecycleState: "PAUSED" }, [localDate]);
        const archived = await create("Today archived", { lifecycleState: "ARCHIVED", restoreState: "ACTIVE" });
        const unscheduled = await create("Not a Friday habit", { frequencyType: "SELECTED_DAYS", selectedWeekdays: 1 });
        const other = await create("Foreign today", weekly, [], foreign);
        const data = await check(invoke(todayRoute, "GET", "/today?timeZone=Asia%2FKolkata"));
        const byId = new Map(data.habits.map((row) => [row.id, row]));
        assert.equal(data.today, localDate);
        assert.equal(byId.get(done.id).completed, true);
        assert.equal(byId.get(earlier.id).weekly.targetAchieved, true);
        assert.equal(byId.get(earlier.id).pending, false);
        assert.equal(byId.get(pending.id).pending, true);
        for (const habit of [paused, archived, unscheduled, other]) assert.equal(byId.has(habit.id), false);
        assert.equal(data.pendingCount, data.habits.filter(({ pending }) => pending).length);
    });

    await t.test("failure after child write rolls back completion, undo, and version", async () => {
        const habit = await create("Rollback fixture", {}, ["2026-11-05"]);
        const failingWriter = {
            $transaction: (run, options) => db.$transaction((tx) => run({
                $queryRaw: (...args) => tx.$queryRaw(...args),
                habitPeriod: tx.habitPeriod,
                habitCompletion: tx.habitCompletion,
                habit: { updateMany: () => ({ count: 0 }) },
            }), options),
        };
        await assert.rejects(setHabitCompletion(failingWriter, owner, habit.id, localDate, localDate, true, false), { code: "CONCURRENT_MODIFICATION" });
        await assert.rejects(setHabitCompletion(failingWriter, owner, habit.id, "2026-11-05", localDate, false, true), { code: "CONCURRENT_MODIFICATION" });
        assert.equal(await count(habit.id), 1);
        const row = await db.habitCompletion.findFirstOrThrow({ where: { habitId: habit.id } });
        assert.equal(row.completedOn.toISOString().slice(0, 10), "2026-11-05");
        assert.equal(await readVersion(habit.id), 0);
    });
});
