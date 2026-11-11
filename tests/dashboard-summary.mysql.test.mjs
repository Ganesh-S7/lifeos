import "./helpers/register-typescript.mjs";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { registerHooks } from "node:module";
import { performance } from "node:perf_hooks";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { monthlyActivityComparison } from "../src/features/finance/utils/finance-comparisons.ts";

test("dashboard summary on local MySQL", {
    skip: process.env.LIFEOS_TEST_MYSQL_DASHBOARD !== "1", timeout: 60000,
}, async (t) => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    assert.notEqual(process.env.NODE_ENV, "production");
    assert.ok(url.protocol === "mysql:" && url.hostname === "localhost" && (url.port || "3306") === "3306" &&
        url.pathname === "/lifeos" && !url.search && !url.hash);
    for (const { address } of await lookup("localhost", { all: true })) assert.ok(["127.0.0.1", "::1"].includes(address));

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { databaseAdapterOptions } = await import("../src/lib/server/database-config.ts");
    const { addCalendarDays, calendarStorageDate: date } = await import("../src/features/goals-habits/utils/calendar.ts");
    const db = new PrismaClient({ adapter: new PrismaMariaDb({ ...databaseAdapterOptions(), allowPublicKeyRetrieval: true }),
        log: [{ emit: "event", level: "query" }] });
    const queries = [];
    db.$on("query", ({ query }) => queries.push(query));
    const prefix = "dashboard-test-" + randomUUID();
    const users = [];
    const boundary = { session: null, db };
    const key = Symbol.for("lifeos.dashboard.mysql");
    const ref = 'globalThis[Symbol.for("lifeos.dashboard.mysql")]';
    globalThis[key] = boundary;
    const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
        const source = specifier === "@/lib/auth" ? `export const auth={api:{getSession:()=>${ref}.session}};`
            : specifier === "@/lib/prisma" ? `export const prisma=new Proxy({}, {get:(_,key)=>{const db=${ref}.db; const value=db[key]; return typeof value==='function'?value.bind(db):value;}});` : null;
        if (source) return { url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true };
        if (specifier.startsWith("@/")) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
        return nextResolve(specifier, context);
    } });
    t.after(async () => {
        hooks.deregister();
        delete globalThis[key];
        try {
            for (const user of users) assert.equal((await db.user.deleteMany({ where: user })).count, 1);
        } finally { await db.$disconnect(); }
    });
    for (const label of ["owner", "foreign"]) {
        const id = `${prefix}-${label}`;
        const email = `${id}@example.invalid`;
        await db.user.create({ data: { id, email, name: "Synthetic dashboard fixture" } });
        users.push({ id, email });
    }
    const [owner, foreign] = users.map(({ id }) => id);
    const instant = new Date("2026-03-30T20:00:00Z");
    const today = "2026-03-31";
    t.mock.timers.enable({ apis: ["Date"], now: instant });
    const { GET } = await import("../src/app/api/dashboard/route.ts");
    const call = async (zone = "Asia/Kolkata") => {
        queries.length = 0;
        const start = performance.now();
        const response = await GET(new Request(`http://localhost/api/dashboard?timeZone=${encodeURIComponent(zone)}`));
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("Cache-Control"), "private, no-store");
        const body = await response.text();
        const result = JSON.parse(body);
        return { result, bytes: Buffer.byteLength(body), sql: [...queries], milliseconds: Math.round(performance.now() - start) };
    };
    const amount = (type, value, day, extras = {}) => ({ userId: owner, type, amount: value, date: date(day), description: "Synthetic transaction", ...extras });
    const application = (company, status, day, extras = {}) => ({ userId: owner, company, role: "Synthetic role", status,
        appliedOn: date(day), updatedAt: date(day), ...extras });
    const makeHabits = async (rows) => {
        await db.habit.createMany({ data: rows.map(({ id, name, userId }) => ({ id, name, userId })) });
        await db.habitPeriod.createMany({ data: rows.map(({ id, weeklyTarget }) => ({ habitId: id,
            effectiveFrom: date("2026-01-01"), lifecycleState: "ACTIVE", frequencyType: weeklyTarget ? "WEEKLY_TARGET" : "DAILY", weeklyTarget })) });
    };
    boundary.session = { user: { id: owner } };
    await t.test("empty dashboard distinguishes zero totals and absent Health data", async () => {
        const { result } = await call();
        assert.equal(result.today, today);
        assert.equal(result.asOf, instant.toISOString());
        assert.deepEqual(result.finance.data.monthToDate, { from: "2026-03-01", through: today,
            income: "0.00", expenses: "0.00", netCashFlow: "0.00", hasActivity: false });
        assert.deepEqual(result.health.data, { hasTodayLog: false, todayMeasures: {}, highlights: [], targets: {} });
        assert.deepEqual(result.career.data, { activeApplicationCount: 0, submittedPreviousSevenDays: 0, recentApplications: [] });
        assert.deepEqual(result.goalsHabits.data, { openGoals: [], todayHabits: { pendingCount: 0, completedCount: 0, eligibleCount: 0, habits: [] } });
        assert.deepEqual(result.recentActivity, { ok: true, data: [] });
    });

    const ledger = [amount("income", "100.12", today), amount("expense", "12.32", today, { isUntracked: true }),
        amount("expense", "1.10", "2026-03-01"), amount("income", "40.10", "2026-02-28"),
        amount("expense", "2.01", "2026-02-28"), amount("transfer", "999.00", today),
        amount("investment_purchase", "999.00", today), amount("investment_sale", "999.00", today),
        amount("income", "999.00", "2026-04-01")];
    await db.financeTransaction.createMany({ data: [...ledger, amount("income", "9999.00", today, { userId: foreign })] });
    await db.healthLog.createMany({ data: [
        { userId: owner, date: date(today), steps: 0 },
        { userId: owner, date: date("2026-03-15"), sleepMinutes: 421 },
        { userId: owner, date: date("2026-04-01"), sleepMinutes: 999 },
        { userId: foreign, date: date(today), sleepMinutes: 999 },
    ] });
    await db.healthTargets.createMany({ data: [{ userId: owner, stepsPerDay: 7500 }, { userId: foreign, sleepMinutesPerDay: 999 }] });
    await db.careerApplication.createMany({ data: [application("Recent", "APPLIED", today),
        application("Boundary", "NO_RESPONSE", "2026-03-24"), application("Last night", "SCREENING", "2026-03-30"),
        application("Outside", "OFFER", "2026-03-23"), application("Archived", "APPLIED", "2026-03-30", { archivedAt: instant }),
        application("Other person", "INTERVIEW", "2026-03-30", { userId: foreign })] });
    for (const [index, trackingType] of ["OUTCOME", "MEASURABLE", "MILESTONE", "OUTCOME"].entries()) {
        await db.goal.create({ data: { userId: owner, trackingType, title: `Goal ${index}`, description: "Private goal description",
            updatedAt: date(addCalendarDays(today, -index)), status: index === 0 ? "PAUSED" : "IN_PROGRESS",
            ...(trackingType === "MEASURABLE" ? { currentValue: "10.25", targetValue: "20.00", unit: "km" } : {}),
            ...(trackingType === "MILESTONE" ? { milestones: { create: [{ title: "Done", position: 0, isCompleted: true }, { title: "Next", position: 1 }] } } : {}),
        } });
    }
    await db.goal.create({ data: { userId: foreign, title: "Foreign goal", trackingType: "OUTCOME" } });
    await makeHabits([{ userId: owner, id: `${prefix}-base`, name: "Daily" }, { userId: foreign, id: `${prefix}-foreign-habit`, name: "Foreign habit" }]);

    let baseline;
    await t.test("module parity, exact day windows, minimal projection, and ownership isolation", async () => {
        baseline = await call();
        const { result } = baseline;
        assert.ok([result.finance, result.health, result.career, result.goalsHabits].every(({ ok }) => ok));
        const parity = monthlyActivityComparison(ledger.map((row) => ({ ...row, date: row.date.toISOString().slice(0, 10), amount: Number(row.amount) })), new Date(2026, 2, 31));
        for (const field of ["income", "expenses", "netCashFlow"]) {
            assert.equal(result.finance.data.monthToDate[field], parity.current[field].toFixed(2));
            assert.equal(result.finance.data.comparison.previous[field], parity.previous[field].toFixed(2));
            assert.equal(result.finance.data.comparison.change[field], (parity.current[field] - parity.previous[field]).toFixed(2));
        }
        assert.deepEqual(result.health.data, { hasTodayLog: true, todayMeasures: { steps: 0 }, targets: { stepsPerDay: 7500 },
            highlights: [{ key: "steps", value: 0, date: today }, { key: "sleepMinutes", value: 421, date: "2026-03-15" }] });
        assert.equal(result.career.data.activeApplicationCount, 3);
        assert.equal(result.career.data.submittedPreviousSevenDays, 2);
        assert.deepEqual(result.career.data.recentApplications.map(({ company }) => company), ["Recent", "Last night"]);
        assert.deepEqual(result.goalsHabits.data.openGoals.map(({ title, progress }) => [title, progress.visualPercent]),
            [["Goal 0", null], ["Goal 1", 51.25], ["Goal 2", 50]]);
        assert.deepEqual(result.goalsHabits.data.openGoals.map(({ milestones }) => milestones), [null, null, { completed: 1, total: 2 }]);
        assert.equal(result.goalsHabits.data.todayHabits.eligibleCount, 1);
        assert.ok(!JSON.stringify(result).match(/Foreign|Private goal description|Synthetic transaction/));
        const { result: utc } = await call("UTC");
        assert.equal(utc.today, "2026-03-30");
        assert.equal(utc.asOf, result.asOf);
        assert.equal(utc.finance.data.monthToDate.income, "0.00");
        assert.equal(utc.health.data.hasTodayLog, false);
        assert.equal(utc.career.data.submittedPreviousSevenDays, 2);
        assert.equal(utc.goalsHabits.data.todayHabits.pendingCount, 1);
    });

    await t.test("older Finance and Health history leaves summary query shape and size unchanged", async (sub) => {
        const past = Array.from({ length: 500 }, (_, index) => addCalendarDays("2026-01-01", -index));
        await db.financeTransaction.createMany({ data: past.map((day) => amount("expense", "8.25", day, { recordedAt: date(day) })) });
        await db.healthLog.createMany({ data: past.map((day) => ({ userId: owner, date: date(day), sleepMinutes: 123, createdAt: date(day) })) });
        const grown = await call();
        assert.deepEqual(grown.result, baseline.result);
        assert.equal(grown.sql.length, baseline.sql.length);
        assert.equal(grown.bytes, baseline.bytes);
        const ledgerReads = grown.sql.filter((sql) => sql.includes("finance_transactions"));
        const healthReads = grown.sql.filter((sql) => sql.includes("health_logs"));
        assert.equal(ledgerReads.length, 3);
        assert.ok(ledgerReads.every((sql) => /LIMIT/i.test(sql) || (/SUM\(/i.test(sql) && /GROUP BY/i.test(sql) && /`date`\s*>=/i.test(sql) && /`date`\s*<=/i.test(sql))));
        assert.equal(healthReads.length, 3);
        assert.ok(healthReads.every((sql) => /LIMIT/i.test(sql)));
        sub.diagnostic(`Summary SQL events ${baseline.sql.length} → ${grown.sql.length}, response ${baseline.bytes} → ${grown.bytes} bytes, elapsed ${baseline.milliseconds} → ${grown.milliseconds} ms after 500 older rows per module`);
    });

    await t.test("precision and capped habit preview preserve totals across pages", async (sub) => {
        await db.financeTransaction.createMany({ data: [amount("income", "90071992547409.93", today), amount("expense", "0.01", today)] });
        const rows = Array.from({ length: 110 }, (_, index) => ({ userId: owner, id: `${prefix}-habit-${index}`,
            name: `A habit ${String(index).padStart(3, "0")}`, weeklyTarget: index < 9 ? 1 : null }));
        await makeHabits(rows);
        await db.habitCompletion.createMany({ data: [...rows.slice(0, 9).map(({ id }) => ({ habitId: id, completedOn: date("2026-03-30") })),
            { habitId: rows.at(-1).id, completedOn: date(today) }] });
        const grown = await call();
        const finance = grown.result.finance.data.monthToDate;
        assert.equal(finance.income, "90071992547510.05");
        assert.equal(finance.expenses, "13.43");
        assert.equal(finance.netCashFlow, "90071992547496.62");
        const habits = grown.result.goalsHabits.data.todayHabits;
        assert.deepEqual([habits.eligibleCount, habits.pendingCount, habits.completedCount, habits.habits.length], [102, 101, 1, 8]);
        assert.ok(habits.habits.every((habit) => habit.pending || habit.completed));
        assert.equal(habits.habits[0].name, "A habit 009");
        assert.ok(habits.habits.some((habit) => habit.completed), "Completed habits remain represented beyond the alphabetical cap");
        assert.ok(grown.sql.length > baseline.sql.length);
        sub.diagnostic(`111 active habits, eight preview rows. SQL events ${baseline.sql.length} → ${grown.sql.length}, response ${baseline.bytes} → ${grown.bytes} bytes, elapsed ${baseline.milliseconds} → ${grown.milliseconds} ms`);
    });

    await t.test("section failure keeps other results and redacts the original error", async (sub) => {
        const log = sub.mock.method(console, "error", () => {});
        boundary.db = new Proxy(db, { get(target, name) {
            if (name === "healthTargets") return { findUnique: async () => { throw Error("sensitive fixture details"); } };
            return Reflect.get(target, name);
        } });
        try {
            const { result } = await call();
            assert.deepEqual(result.health, { ok: false, error: "SECTION_UNAVAILABLE", message: "Unable to load Health." });
            assert.ok([result.finance, result.career, result.goalsHabits].every(({ ok }) => ok));
            assert.deepEqual(log.mock.calls[0].arguments, ["[GET /api/dashboard] Health", { errorClass: "Error" }]);
        } finally { boundary.db = db; }
    });

    await t.test("restored widgets return owner-scoped date ranges, aggregates, and at most five recent logs", async () => {
        const { GET: getWidget } = await import("../src/app/api/dashboard/widgets/route.ts");
        const request = (search) => getWidget(new Request(`http://localhost/api/dashboard/widgets?${search}`));
        for (const search of ["widget=unknown&timeZone=UTC", "widget=finance&timeZone=Invalid/Zone", "widget=finance&timeZone=UTC&userId=foreign",
            "widget=finance&timeZone=UTC&range=3M", "widget=financeTrend&timeZone=UTC&range=4M", "widget=financeTrend&timeZone=UTC&range=3M&range=6M"]) {
            assert.equal((await request(search)).status, 400);
        }
        boundary.session = null;
        assert.equal((await request("widget=finance&timeZone=UTC")).status, 401);
        boundary.session = { user: { id: owner } };
        const widget = async (key) => {
            queries.length = 0;
            const response = await request(`widget=${key}&timeZone=Asia%2FKolkata`);
            assert.equal(response.status, 200);
            assert.equal(response.headers.get("Cache-Control"), "private, no-store");
            return response.json();
        };
        await db.healthLog.createMany({ data: [
            { userId: owner, date: date("2026-01-01"), weightKg: "68.05" },
            { userId: owner, date: date("2025-12-31"), weightKg: "99.00" },
            { userId: foreign, date: date("2026-03-01"), weightKg: "77.00" },
        ], skipDuplicates: true });
        // Jan 1 and Dec 31 already exist as older-history fixtures.
        for (const [day, value] of [["2026-01-01", "68.05"], ["2025-12-31", "99.00"]]) {
            await db.healthLog.update({ where: { userId_date: { userId: owner, date: date(day) } }, data: { weightKg: value } });
        }
        assert.deepEqual(await widget("weightTrend"), [{ date: "2026-01-01", weightKg: 68.05 }]);
        assert.equal(queries.filter((query) => query.includes("health_logs")).length, 1);
        assert.equal((await widget("recentHealth")).length, 5);
        assert.ok(queries.some((query) => query.includes("health_logs") && /LIMIT/i.test(query)));
        const measurements = await widget("measurements");
        assert.equal(measurements.logs.find((log) => log.date === today).steps, 0);
        assert.ok(measurements.logs.length <= 7);
        const trend = await widget("financeTrend");
        assert.deepEqual(trend.map(({ month }) => month), ["2026-03"]);
        assert.equal(trend.at(-1).expenses, 13.43);
        assert.ok(queries.some((query) => query.includes("finance_transactions") && /GROUP BY/i.test(query)));
        const spending = await widget("spending");
        assert.deepEqual(spending, [{ category: "Other", amount: 13.43 }]);
    });

    await t.test("finance trend combines owner snapshots and ledger months without double counting", async () => {
        t.mock.timers.setTime(Date.parse("2027-01-09T19:00:00Z")); // Jan 10 in Kolkata
        const { readHistoricalSource } = await import("../src/features/finance/monthly/server/historical-import.ts");
        const { history } = readHistoricalSource();
        const seed = history.find(({ month }) => month === "2026-09");
        await db.monthlyFinanceSnapshot.createMany({ data: [
            { userId: owner, ...seed }, { userId: foreign, ...seed, month: "2026-10" },
        ] });
        await db.financeTransaction.createMany({ data: [
            amount("income", "99999.00", "2026-09-01"), amount("expense", "999.00", "2026-10-01"),
            amount("income", "34800.00", "2026-12-01"), amount("expense", "30000.00", "2026-12-10"),
            amount("expense", "200.00", "2026-12-10", { isUntracked: true }),
            amount("investment_purchase", "1000.00", "2026-12-11"), amount("investment_sale", "100.00", "2026-12-12"),
            amount("transfer", "400.00", "2026-12-13"),
            amount("income", "10.00", "2027-01-10"), amount("expense", "20.25", "2027-01-10"),
            amount("expense", "9999.00", "2027-01-11"), amount("income", "99999.00", "2027-01-10", { userId: foreign }),
        ] });
        const { GET: getWidget } = await import("../src/app/api/dashboard/widgets/route.ts");
        const getTrend = async (range) => {
            const response = await getWidget(new Request(`http://localhost/api/dashboard/widgets?widget=financeTrend&timeZone=Asia%2FKolkata&range=${range}`));
            assert.equal(response.status, 200);
            return response.json();
        };
        const points = await getTrend("All");
        const ordinary = seed.total - seed.categories.find(({ name }) => name === "Invest").amount;
        assert.deepEqual(points, [
            { month: "2026-09", source: "historical", income: seed.income, expenses: ordinary, savings: Math.max(0, seed.income - ordinary) },
            { month: "2026-12", source: "live", income: 34800, expenses: 30200, savings: 4600 },
            { month: "2027-01", source: "live", income: 10, expenses: 20.25, savings: 0 },
        ]);
        assert.deepEqual(await getTrend("3M"), points.slice(1));
    });
});
