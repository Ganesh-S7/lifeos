import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { Decimal } from "@prisma/client/runtime/client";
import { activityDestination, activityLink } from "../src/features/dashboard/types/recent-activity.ts";

const { latestActivities, formatActivityDate } = await import("../src/features/dashboard/utils/activity-date.ts");
const { readRecentActivity } = await import("../src/features/dashboard/server/recent-activity.ts");
const instant = new Date("2026-11-11T12:00:00Z");
const date = new Date("2026-11-01T00:00:00Z");
const eventTime = (index = 0) => new Date(instant.getTime() - index * 1000);
const amount = (id, type = "expense", recordedAt = instant) => ({ id, userId: "owner", type, category: "Groceries",
    isUntracked: false, amount: new Decimal("850.25"), date, recordedAt, privateNote: "private fixture" });
const log = (id) => ({ id, userId: "owner", date, createdAt: instant, updatedAt: eventTime(-1),
    weightKg: new Decimal("0.00"), steps: 0, sleepMinutes: 480, waterMl: null, caloriesKcal: null, proteinGrams: null, carbsGrams: null, fiberGrams: null });
const application = { id: "application", userId: "owner", company: "Fixture Company", role: "Developer", createdAt: instant, status: "OFFER" };
const habit = { id: "habit", userId: "owner", name: "Gym" };

function database(rows = {}) {
    const calls = [];
    const models = ["financeTransaction", "healthLog", "careerApplication", "careerApplicationStatusHistory", "goal", "habitCompletion"];
    const client = Object.fromEntries(models.map((model) => [model, {
        fields: { toStatus: { field: "toStatus" } },
        async findMany(query) {
            calls.push([model, query]);
            const owner = query.where.userId ?? query.where.application?.userId ?? query.where.habit?.userId;
            assert.equal(owner, "owner");
            assert.equal(query.take, 5);
            assert.equal(query.orderBy[1].id, "desc");
            const time = Object.keys(query.orderBy[0])[0];
            assert.equal(query.where[time].lte, instant);
            return (rows[model] ?? []).filter((row) => {
                const userId = row.userId ?? row.application?.userId ?? row.habit?.userId;
                return userId === owner && row[time] <= instant &&
                    (model !== "financeTransaction" || query.where.type.in.includes(row.type)) &&
                    (model !== "careerApplicationStatusHistory" || (row.fromStatus && row.fromStatus !== row.toStatus));
            }).sort((a, b) => b[time] - a[time] || b.id.localeCompare(a.id)).slice(0, query.take);
        },
    }]));
    return { client, calls, read: () => readRecentActivity(client, "owner", "Asia/Kolkata", instant) };
}

test("each Finance record produces one precisely formatted event including transfers and both investment trades", async () => {
    for (const [type, title, activityType, href] of [
        ["expense", "Expense recorded", "expense_recorded", "/finance/expenses"],
        ["income", "Income recorded", "income_recorded", "/finance"],
        ["transfer", "Transfer recorded", "transfer_recorded", "/finance"],
        ["investment_purchase", "Investment purchase recorded", "investment_purchase_recorded", "/finance"],
        ["investment_sale", "Investment sale recorded", "investment_sale_recorded", "/finance"],
    ]) {
        const db = database({ financeTransaction: [amount("record", type)] });
        const [item] = await db.read();
        assert.deepEqual(item, { id: `finance:record:${activityType}`, module: "finance", activityType, title,
            description: "Groceries · ₹850.25", eventDate: instant.toISOString(), calendarDate: "2026-11-01", href });
        assert.equal(db.calls.length, 6);
        assert.deepEqual(Object.keys(db.calls[0][1].select).sort(), ["amount", "category", "date", "id", "isUntracked", "recordedAt", "type"]);
    }
    const untracked = amount("untracked");
    Object.assign(untracked, { category: null, isUntracked: true, amount: new Decimal("90071992547409.93") });
    const rows = await database({ financeTransaction: [untracked, amount("unsupported", "fee")] }).read();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].description, "Untracked expense · ₹9,00,71,99,25,47,409.93");
});

test("Health preserves recorded zeroes and logged dates, and only supported Goal and Habit events are emitted", async () => {
    const db = database({ healthLog: [log("health")], goal: [{ id: "goal", userId: "owner", title: "Save for PS5", createdAt: instant,
        updatedAt: eventTime(-10), status: "COMPLETED", privateDescription: "private" }],
        habitCompletion: [{ id: "completion", createdAt: instant, completedOn: date, habit }] });
    const rows = await db.read();
    const health = rows.find(({ module }) => module === "health");
    assert.equal(health.title, "Health log recorded");
    assert.equal(health.description, "Weight: 0 kg · Steps: 0 · Sleep: 8h");
    assert.equal(health.eventDate, instant.toISOString());
    assert.equal(health.calendarDate, "2026-11-01");
    assert.equal(health.href, "/health");
    assert.deepEqual(rows.find(({ module }) => module === "goals"), {
        id: "goals:goal:goal_created", module: "goals", activityType: "goal_created", title: "Goal created",
        description: "Save for PS5", eventDate: instant.toISOString(), href: "/goals-habits/goals/goal",
    });
    const completion = rows.find(({ module }) => module === "habits");
    assert.equal(completion.calendarDate, "2026-11-01");
    assert.equal(completion.eventDate, instant.toISOString());
    assert.equal(completion.href, "/goals-habits/habits/habit");
    assert.deepEqual(rows.map(({ activityType }) => activityType).sort(), ["goal_created", "habit_completed", "health_log_recorded"]);
    assert.doesNotMatch(JSON.stringify(rows), /private|updatedAt|completed_goal|undo|waterMl/);
    assert.deepEqual(await database().read(), []);
});

test("Career uses actual transitions and excludes initial history and same-status duplicates", async () => {
    const db = database({ careerApplication: [{ ...application, archivedAt: instant }], careerApplicationStatusHistory: [
        { id: "initial", application, fromStatus: null, toStatus: "INTERESTED", changedAt: instant },
        { id: "noop", application, fromStatus: "INTERVIEW", toStatus: "INTERVIEW", changedAt: instant },
        { id: "history", application, fromStatus: "APPLIED", toStatus: "INTERVIEW", changedAt: instant },
    ] });
    const rows = await db.read();
    assert.equal(rows.length, 2);
    assert.ok(rows.every(({ href }) => href === "/career/applications/application"));
    const history = rows.find(({ activityType }) => activityType === "application_status_changed");
    assert.equal(history.description, "Fixture Company · Developer · Applied → Interview");
    assert.doesNotMatch(history.description, /Offer/);
    assert.ok(db.calls[3][1].where.NOT.fromStatus.equals);
    assert.equal(db.calls[2][1].where.archivedAt, undefined);
});

test("bounded candidates yield the global latest five with ownership, future timestamps and stable ties respected", async () => {
    const finance = Array.from({ length: 9 }, (_, i) => amount(`record-${i}`, "income", eventTime(i + 2)));
    const foreign = { ...amount("foreign"), userId: "foreign" };
    const future = amount("future", "income", eventTime(-1));
    const health = log("health");
    const career = { ...application, createdAt: eventTime(1) };
    const db = database({ financeTransaction: [...finance.reverse(), foreign, future], healthLog: [health], careerApplication: [career] });
    const rows = await db.read();
    assert.equal(rows.length, 5);
    assert.deepEqual(rows.map(({ module }) => module), ["health", "career", "finance", "finance", "finance"]);
    assert.deepEqual(rows.map(({ eventDate }) => eventDate), [0, 1, 2, 3, 4].map((i) => eventTime(i).toISOString()));
    assert.doesNotMatch(JSON.stringify(rows), /foreign|future|private/);
    const tied = database({ financeTransaction: Array.from({ length: 8 }, (_, i) => amount(String(i), i % 2 ? "income" : "expense")) });
    assert.deepEqual((await tied.read()).map(({ id }) => id.split(":")[1]), ["7", "6", "5", "4", "3"]);
});

test("calendar dates are never shifted, while recorded instants use the viewer timezone", () => {
    const late = "2026-11-01T20:00:00.000Z";
    assert.match(formatActivityDate(late, "Asia/Kolkata"), /^2 Nov 2026/);
    assert.match(formatActivityDate(late, "America/Los_Angeles"), /^1 Nov 2026/);
    assert.equal(formatActivityDate("2026-11-01", "Asia/Kolkata"), "1 Nov 2026");
    assert.equal(formatActivityDate("2026-11-01", "America/Los_Angeles"), "1 Nov 2026");
    const rows = [{ id: "date-b", eventDate: "2026-11-02" }, { id: "date-a", eventDate: "2026-11-02" },
        { id: "instant", eventDate: late }];
    const original = structuredClone(rows);
    assert.deepEqual(latestActivities(rows, "Asia/Kolkata").map(({ id }) => id), ["instant", "date-b", "date-a"]);
    assert.deepEqual(latestActivities(rows, "UTC").map(({ id }) => id), ["date-b", "date-a", "instant"]);
    assert.deepEqual(rows, original);
});

test("navigation uses implemented destinations and safe module fallbacks", () => {
    assert.equal(activityDestination("goals", "goal_created", "a/b"), "/goals-habits/goals/a%2Fb");
    assert.equal(activityDestination("habits", "habit_completed", ""), "/goals-habits/habits");
    assert.equal(activityDestination("unknown", "unknown"), undefined);
    for (const href of ["https://example.invalid", "javascript:alert(1)", "/unimplemented", "/career/applications/x/extra", "/career/applications/x?redirect=evil"]) {
        assert.equal(activityLink({ module: "career", activityType: "application_created", href }), "/career");
    }
    assert.equal(activityLink({ module: "career", activityType: "application_created", href: "/career/applications/safe" }), "/career/applications/safe");
});
