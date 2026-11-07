import "./helpers/register-typescript.mjs";
import "dotenv/config";
import { sameOriginHeaders, testOrigin } from "./helpers/mutation-request.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

test("Goals & Habits overview on local MySQL", {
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
    const key = Symbol.for("lifeos.overview.mysql");
    const ref = 'globalThis[Symbol.for("lifeos.overview.mysql")]';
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
        const id = "goals-habits-overview-" + randomUUID();
        const email = id + "@example.invalid";
        await db.user.create({ data: { id, email, name } });
        users.push({ id, email });
    }
    const [owner, foreign] = users.map(({ id }) => id);
    const session = (id) => { boundary.session = id ? { user: { id } } : null; };



    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-05T20:00:00Z") });
    const { GET } = await import("../src/app/api/goals-habits/route.ts");
    const { readTodayHabits } = await import("../src/features/goals-habits/server/habit-tracking-service.ts");
    const { addCalendarDays, calendarStorageDate } = await import("../src/features/goals-habits/utils/calendar.ts");
    const today = "2026-11-06";
    const base = testOrigin + "/api/goals-habits";
    const query = (days, zone = "Asia/Kolkata") => {
        const params = new URLSearchParams({ timeZone: zone });
        if (days) params.set("days", String(days));
        return "?" + params;
    };
    const call = (search = query()) => GET(new Request(base + search, { headers: sameOriginHeaders() }));
    const check = async (pending, status = 200) => {
        const response = await pending;
        const data = await response.json();
        assert.equal(response.status, status, JSON.stringify(data));
        assert.equal(response.headers.get("Cache-Control"), "private, no-store");
        return data;
    };
    const createGoal = (title, status, fields = {}, userId = owner) =>
        db.goal.create({ data: { title, status, trackingType: "OUTCOME", userId, ...fields } });
    const createHabit = (name, period = {}, dates = [], userId = owner) => db.habit.create({ data: {
        userId, name, periods: { create: { effectiveFrom: calendarStorageDate("2026-09-01"), lifecycleState: "ACTIVE", frequencyType: "DAILY", ...period } },
        completions: { create: dates.map((date) => ({ completedOn: calendarStorageDate(date) })) },
    } });
    const selected = (selectedWeekdays) => ({ frequencyType: "SELECTED_DAYS", selectedWeekdays });
    const weekly = (weeklyTarget) => ({ frequencyType: "WEEKLY_TARGET", weeklyTarget });

    await t.test("auth, strict ranges and timezones, default range, and empty data", async () => {
        await check(call(), 401);
        session(owner);
        await check(call("?days=30"), 400);
        await check(call(query(15)), 400);
        await check(call(query(30, "Invalid/Zone")), 400);
        await check(call(query(30) + "&userId=" + foreign), 400);
        const empty = await check(call());
        assert.equal(empty.days, 30);
        assert.equal(empty.goalCount, 0);
        assert.deepEqual(empty.statusCounts, { NOT_STARTED: 0, IN_PROGRESS: 0, PAUSED: 0, COMPLETED: 0, CANCELLED: 0 });
        assert.deepEqual(empty.todayProgress, { completed: 0, eligible: 0 });
        assert.deepEqual(empty.activeGoals, []);
        assert.deepEqual(empty.todayHabits.habits, []);
        assert.equal(empty.activity.length, 30);
        assert.ok(empty.activity.every(({ count }) => count === 0));
    });

    const basic = ["NOT_STARTED", "IN_PROGRESS", "PAUSED", "COMPLETED", "CANCELLED"];
    for (const status of basic) await createGoal(status, status, { updatedAt: new Date("2026-10-15") });
    const measured = await createGoal("Measured", "IN_PROGRESS", { trackingType: "MEASURABLE", currentValue: "15.50", targetValue: "10.00",
        unit: "km", targetDate: calendarStorageDate("2026-11-20"), updatedAt: new Date("2026-11-04") });
    const emptyMilestones = await createGoal("Empty milestones", "NOT_STARTED", { trackingType: "MILESTONE", updatedAt: new Date("2026-11-02") });
    const milestones = await createGoal("Milestones", "PAUSED", { trackingType: "MILESTONE", updatedAt: new Date("2026-11-03"),
        milestones: { create: [{ title: "First", isCompleted: true, position: 0 }, { title: "Second", position: 1 }] } });
    await createGoal("Other owner", "COMPLETED", {}, foreign);

    const past = "2026-11-05";
    const day6 = addCalendarDays(today, -6);
    const day29 = addCalendarDays(today, -29);
    const day59 = addCalendarDays(today, -59);
    await createHabit("Daily done", {}, [today, day6, addCalendarDays(today, -60)]);
    await createHabit("Friday pending", selected(16));
    await createHabit("Monday only", selected(1));
    await createHabit("Weekly pending", weekly(2), [past]);
    await createHabit("Weekly done earlier", weekly(1), [past]);
    await createHabit("Weekly done today", weekly(1), [today]);
    await createHabit("Paused history", { lifecycleState: "PAUSED" }, [day29]);
    await createHabit("Archived history", { lifecycleState: "ARCHIVED", restoreState: "ACTIVE" }, [day59, day6]);
    await createHabit("Foreign habit", {}, [today], foreign);

    await t.test("all four summary values, exact distribution, Today consistency and bounded preview", async () => {
        const data = await check(call());
        assert.deepEqual([data.openGoalCount, data.completedGoalCount, data.activeHabitCount], [6, 1, 6]);
        assert.deepEqual(data.todayProgress, { completed: 2, eligible: 4 });
        assert.equal(data.habitCount, 8);
        assert.equal(data.goalCount, 8);
        assert.deepEqual(data.statusCounts, { NOT_STARTED: 2, IN_PROGRESS: 2, PAUSED: 2, COMPLETED: 1, CANCELLED: 1 });
        const todayData = await readTodayHabits(db, owner, today);
        assert.deepEqual(data.todayHabits, todayData);
        assert.equal(data.todayHabits.habits.find(({ name }) => name === "Weekly done earlier").pending, false);
        assert.equal(data.activeGoals.length, 5);
        assert.deepEqual(data.activeGoals.slice(0, 3).map(({ id }) => id), [measured.id, milestones.id, emptyMilestones.id]);
        assert.equal(data.activeGoals[0].targetDate, "2026-11-20");
        assert.equal(data.activeGoals[0].progress.percentage, "155.00");
        assert.equal(data.activeGoals[0].progress.visualPercent, 100);
        assert.equal(data.activeGoals[1].progress.visualPercent, 50);
        assert.equal(data.activeGoals[2].progress.visualPercent, null);
        assert.equal(data.activeGoals[3].progress.visualPercent, null);
    });

    await t.test("7/30/60 day inclusive ranges zero-fill DATE buckets and count inactive history", async () => {
        for (const [days, first, firstCount] of [[7, day6, 2], [30, day29, 1], [60, day59, 1]]) {
            const data = await check(call(query(days)));
            assert.equal(data.activity.length, days);
            assert.deepEqual(data.activity[0], { date: first, count: firstCount });
            assert.deepEqual(data.activity.at(-1), { date: today, count: 2 });
            assert.equal(data.activity.find(({ date }) => date === past).count, 2);
            assert.ok(data.activity.some(({ count }) => count === 0));
            assert.deepEqual(data.activity.map(({ date }) => date), data.activity.map(({ date }) => date).sort());
        }
        const utc = await check(call(query(7, "UTC")));
        assert.deepEqual(utc.activity.at(-1), { date: past, count: 2 });
        assert.ok(!utc.activity.some(({ date }) => date === today));
    });

    await t.test("Today preview remains bounded while summary counts cross a database page", async () => {
        session(foreign);
        const ids = Array.from({ length: 101 }, () => "overview-habit-" + randomUUID());
        await db.habit.createMany({ data: ids.map((id) => ({ id, name: "Paged fixture", userId: foreign })) });
        await db.habitPeriod.createMany({ data: ids.map((habitId) => ({ habitId, effectiveFrom: calendarStorageDate(today),
            lifecycleState: "ACTIVE", frequencyType: "DAILY" })) });
        const data = await check(call());
        assert.equal(data.activeHabitCount, 102);
        assert.deepEqual(data.todayProgress, { completed: 1, eligible: 102 });
        assert.equal(data.todayHabits.scheduledCount, 102);
        assert.equal(data.todayHabits.habits.length, 8);
        assert.equal(new Set(data.todayHabits.habits.map(({ id }) => id)).size, 8);
        assert.equal(data.goalCount, 1);
    });
});
