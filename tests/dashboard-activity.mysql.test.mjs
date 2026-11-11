import "./helpers/register-typescript.mjs";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

test("unified dashboard activity uses bounded owner-scoped local MySQL reads", {
    skip: process.env.LIFEOS_TEST_MYSQL_DASHBOARD_ACTIVITY !== "1", timeout: 60000,
}, async (t) => {
    const target = new URL(process.env.DATABASE_URL ?? "");
    assert.notEqual(process.env.NODE_ENV, "production");
    assert.ok(target.protocol === "mysql:" && target.hostname === "localhost" && (target.port || "3306") === "3306" &&
        target.pathname === "/lifeos" && !target.search && !target.hash, "Only localhost:3306/lifeos is permitted.");
    for (const { address } of await lookup("localhost", { all: true })) assert.ok(["127.0.0.1", "::1"].includes(address));

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { databaseAdapterOptions } = await import("../src/lib/server/database-config.ts");
    const { readRecentActivity } = await import("../src/features/dashboard/server/recent-activity.ts");
    const { readDashboardSummary } = await import("../src/features/dashboard/server/dashboard-summary.ts");
    const db = new PrismaClient({ adapter: new PrismaMariaDb({ ...databaseAdapterOptions(), allowPublicKeyRetrieval: true }),
        log: [{ emit: "event", level: "query" }] });
    const queries = [];
    db.$on("query", ({ query, params }) => queries.push({ query, params }));
    const prefix = "dashboard-activity-" + randomUUID();
    const users = [];
    t.after(async () => {
        try {
            for (const user of users) {
                await db.financeTransaction.deleteMany({ where: { userId: user.id } });
                assert.equal((await db.user.deleteMany({ where: user })).count, 1);
            }
        } finally { await db.$disconnect(); }
    });
    for (const label of ["owner", "foreign"]) {
        const id = `${prefix}-${label}`;
        const email = `${id}@example.invalid`;
        await db.user.create({ data: { id, email, name: "Synthetic activity fixture" } });
        users.push({ id, email });
    }
    const [owner, foreign] = users.map(({ id }) => id);
    const now = new Date("2026-11-11T12:00:00.000Z");
    const time = (offset) => new Date(now.getTime() - offset * 1000);
    const day = (value) => new Date(value + "T00:00:00Z");
    const read = () => readRecentActivity(db, owner, "Asia/Kolkata", now);
    assert.deepEqual(await read(), []);

    const application = await db.careerApplication.create({ data: { userId: owner, company: "Fixture Company", role: "Developer",
        status: "OFFER", createdAt: time(50), updatedAt: time(0), statusHistory: { create: [
            { fromStatus: null, toStatus: "INTERESTED", changedAt: time(0) },
            { fromStatus: "INTERVIEW", toStatus: "INTERVIEW", changedAt: time(0) },
            { fromStatus: "APPLIED", toStatus: "INTERVIEW", changedAt: time(2) },
        ] } } });
    const habit = await db.habit.create({ data: { userId: owner, name: "Fixture Gym", createdAt: time(50) } });
    const foreignHabit = await db.habit.create({ data: { userId: foreign, name: "PRIVATE FOREIGN HABIT", createdAt: time(0) } });
    await db.habitCompletion.createMany({ data: [
        { habitId: habit.id, completedOn: day("2026-11-08"), createdAt: time(4) },
        { habitId: foreignHabit.id, completedOn: day("2026-11-11"), createdAt: time(0) },
    ] });
    await db.goal.createMany({ data: [
        { userId: owner, title: "Fixture PS5", trackingType: "OUTCOME", createdAt: time(3), updatedAt: time(0), status: "COMPLETED" },
        { userId: foreign, title: "PRIVATE FOREIGN GOAL", trackingType: "OUTCOME", createdAt: time(0) },
    ] });
    await db.healthLog.createMany({ data: [
        { userId: owner, date: day("2026-11-01"), createdAt: time(1), steps: 0, sleepMinutes: 480 },
        { userId: foreign, date: day("2026-11-11"), createdAt: time(0), steps: 99999 },
    ] });
    await db.careerApplication.create({ data: { userId: foreign, company: "PRIVATE FOREIGN COMPANY", role: "Foreign role",
        createdAt: time(0), statusHistory: { create: { fromStatus: "APPLIED", toStatus: "INTERVIEW", changedAt: time(0) } } } });
    await db.financeTransaction.createMany({ data: [
        { userId: owner, type: "expense", amount: "850.25", category: "Groceries", isUntracked: true, description: "PRIVATE FINANCE NOTE",
            date: day("2026-10-31"), recordedAt: time(0) },
        { userId: foreign, type: "income", amount: "999999.00", description: "PRIVATE FOREIGN FINANCE", date: day("2026-11-11"), recordedAt: time(0) },
    ] });
    queries.length = 0;
    const rows = await read();
    assert.deepEqual(rows.map(({ module }) => module), ["finance", "health", "career", "goals", "habits"]);
    assert.equal(rows.length, 5);
    assert.equal(rows[0].description, "Groceries · ₹850.25");
    assert.equal(rows[0].calendarDate, "2026-10-31");
    assert.equal(rows[1].calendarDate, "2026-11-01");
    assert.equal(rows[1].description, "Steps: 0 · Sleep: 8h");
    assert.match(rows[2].description, /Applied → Interview/);
    assert.doesNotMatch(rows[2].description, /Offer/);
    assert.equal(rows[2].href, `/career/applications/${application.id}`);
    assert.equal(rows[4].calendarDate, "2026-11-08");
    assert.doesNotMatch(JSON.stringify(rows), /PRIVATE|userId|updatedAt|email/);
    assert.ok(queries.length >= 6 && queries.length <= 8);
    assert.ok(queries.every(({ query }) => /LIMIT/i.test(query) || / IN \(/i.test(query)), JSON.stringify(queries));
    assert.ok(!queries.some(({ query }) => /monthly_finance_snapshots|financial_position_snapshots|habit_periods|goal_milestones/.test(query)));
    const beforeQueries = queries.length;
    await db.careerApplication.update({ where: { id: application.id }, data: { archivedAt: now } });
    assert.deepEqual(await read(), rows, "Archiving preserves genuine application activity and its detail destination.");

    // More candidates in every source must leave both global ordering and database reads bounded.
    await db.financeTransaction.createMany({ data: Array.from({ length: 15 }, (_, i) => ({ userId: owner, type: "income", amount: "34800.00",
        description: "Older synthetic income", date: day("2026-11-01"), recordedAt: time(60 + i) })) });
    await db.healthLog.createMany({ data: Array.from({ length: 15 }, (_, i) => ({ userId: owner,
        date: day(`2026-09-${String(i + 1).padStart(2, "0")}`), createdAt: time(60 + i), steps: 10 })) });
    await db.goal.createMany({ data: Array.from({ length: 15 }, (_, i) => ({ userId: owner, title: "Older synthetic goal",
        trackingType: "OUTCOME", createdAt: time(60 + i) })) });
    queries.length = 0;
    assert.deepEqual(await read(), rows);
    assert.equal(queries.length, beforeQueries);
    t.diagnostic(`${queries.length} SQL queries with bounded per-source candidates; five global entries after adding older records.`);

    const allTypes = ["income", "expense", "investment_purchase", "investment_sale", "transfer"];
    const commonTime = time(0);
    const investment = await db.investment.create({ data: { userId: owner, name: "Fixture Fund", type: "Mutual fund",
        valuationSnapshot: "1000.00", valuationSnapshotAt: commonTime } });
    const records = [];
    for (const type of allTypes) records.push(await db.financeTransaction.create({ data: {
        userId: owner, type, amount: "1000.00", description: "Synthetic financial event", date: day("2026-11-11"), recordedAt: commonTime,
        ...(type.startsWith("investment_") ? { investmentId: investment.id } : {}),
    } }));
    const tied = await read();
    assert.equal(tied.length, 5);
    assert.ok(tied.every(({ module }) => module === "finance"));
    assert.deepEqual(tied.map(({ id }) => id.split(":")[1]), records.map(({ id }) => id).concat(rows[0].id.split(":")[1]).sort().reverse().slice(0, 5));
    const removed = await db.habitCompletion.create({ data: { habitId: habit.id, completedOn: day("2026-11-09"), createdAt: time(-1) } });
    await db.habitCompletion.delete({ where: { id: removed.id } });
    assert.ok(!(await read()).some(({ id }) => id.includes(removed.id)));

    const broken = new Proxy(db, { get(target, name) {
        if (name === "careerApplicationStatusHistory") return { fields: target.careerApplicationStatusHistory.fields,
            findMany: async () => { throw Error("PRIVATE_DATABASE_DETAILS"); } };
        const value = Reflect.get(target, name);
        return typeof value === "function" ? value.bind(target) : value;
    } });
    const errors = t.mock.method(console, "error", () => {});
    const summary = await readDashboardSummary(broken, owner, "Asia/Kolkata", now);
    assert.equal(summary.recentActivity.ok, false);
    assert.ok([summary.finance, summary.health, summary.career, summary.goalsHabits].every(({ ok }) => ok));
    assert.doesNotMatch(JSON.stringify(summary), /PRIVATE_DATABASE_DETAILS/);
    assert.deepEqual(errors.mock.calls[0].arguments, ["[GET /api/dashboard] Recent Activity", { errorClass: "Error" }]);
});
