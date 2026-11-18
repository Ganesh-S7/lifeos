import "./helpers/register-typescript.mjs";
import { sameOriginHeaders } from "./helpers/mutation-request.mjs";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";
import { Decimal } from "@prisma/client/runtime/client";

const root = new URL("../src/", import.meta.url);
const state = {};
globalThis[Symbol.for("lifeos.health-log-api")] = state;
registerHooks({ resolve(specifier, context, nextResolve) {
    if (["@/lib/auth", "@/lib/prisma"].includes(specifier)) {
        const name = specifier.endsWith("auth") ? "auth" : "prisma";
        return { url: `data:text/javascript,export const ${name}=globalThis[Symbol.for("lifeos.health-log-api")].${name}`, shortCircuit: true };
    }
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith("@/")) {
        const file = new URL(specifier.slice(2), root);
        for (const suffix of [".ts", ".tsx", ".js"]) {
            if (existsSync(new URL(file.href + suffix))) return nextResolve(file.href + suffix, context);
        }
    }
    return nextResolve(specifier, context);
} });

const owner = "synthetic-health-owner";
const instant = new Date("2026-11-18T00:30:00Z");
const record = (id, date, userId = owner) => ({ id, userId, date: new Date(`${date}T00:00:00Z`),
    steps: 0, weightKg: new Decimal("70.25"), sleepMinutes: 420, createdAt: instant, updatedAt: instant });
state.auth = { api: { getSession: async () => state.session } };
state.prisma = { healthLog: {
    async findFirst({ where }) {
        state.calls.push(["id", where]);
        return state.rows.find(row => row.id === where.id && row.userId === where.userId) ?? null;
    },
    async findUnique({ where: { userId_date: { userId, date } } }) {
        state.calls.push(["date", userId]);
        return state.rows.find(row => row.userId === userId && +row.date === +date) ?? null;
    },
    async create({ data }) {
        state.writes++;
        const saved = { ...record("created", "2026-11-18"), ...data };
        state.rows.push(saved);
        return saved;
    },
    async update({ where, data }) {
        assert.equal(where.userId, owner);
        const saved = state.rows.find(row => row.id === where.id && row.userId === where.userId);
        assert.ok(saved);
        state.writes++;
        Object.assign(saved, data);
        return saved;
    },
} };
const { POST } = await import("../src/app/api/health/logs/route.ts");
const { dashboardWidgetReaders } = await import("../src/features/dashboard/server/dashboard-widgets.ts");
const { readHealthSummary } = await import("../src/features/health/server/health-summary.ts");
const { viewerCalendarDate } = await import("../src/features/goals-habits/utils/calendar.ts");

beforeEach(t => {
    t.mock.timers.enable({ apis: ["Date"], now: instant });
    state.session = { user: { id: owner } };
    state.rows = [];
    state.calls = [];
    state.writes = 0;
});

async function save(body, query = "timeZone=UTC", headers = sameOriginHeaders()) {
    const response = await POST(new Request(`http://localhost/api/health/logs?${query}`, {
        method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
    }));
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return { status: response.status, body: await response.json() };
}

test("current and historical calendar dates are accepted; tomorrow is rejected in the viewer zone", async () => {
    for (const [zone, today, yesterday, tomorrow] of [
        ["UTC", "2026-11-18", "2026-11-17", "2026-11-19"],
        ["Asia/Kolkata", "2026-11-18", "2026-11-17", "2026-11-19"],
        ["America/Los_Angeles", "2026-11-17", "2026-11-16", "2026-11-18"],
    ]) {
        for (const date of [today, yesterday]) assert.equal((await save({ date, steps: 0 }, `timeZone=${zone}`)).status, 200);
        const writes = state.writes;
        const response = await save({ date: tomorrow, steps: 1 }, `timeZone=${zone}`);
        assert.equal(response.status, 400);
        assert.equal(response.body.error, "INVALID_INPUT");
        assert.ok(response.body.details.fieldErrors.date.length);
        assert.equal(state.writes, writes);
    }
});

test("Asia/Kolkata date changes at local midnight, including month and year boundaries", async t => {
    for (const [before, date] of [["2026-11-30T18:29:59Z", "2026-12-01"], ["2026-12-31T18:29:59Z", "2027-01-01"]]) {
        t.mock.timers.setTime(new Date(before).getTime());
        assert.equal((await save({ date, steps: 1 }, "timeZone=Asia/Kolkata")).status, 400);
        t.mock.timers.tick(1000);
        assert.equal((await save({ date, steps: 1 }, "timeZone=Asia/Kolkata")).status, 200);
    }
});

test("invalid calendar dates and missing, invalid or duplicate timezones fail without database calls", async () => {
    for (const date of ["2026-02-29", "2026-02-30", "2026-13-01", "2026-1-1", "2026-11-18T00:00:00Z"]) {
        assert.equal((await save({ date, steps: 1 })).status, 400);
    }
    for (const query of ["", "timeZone=", "timeZone=Invalid/Zone", "timeZone=UTC&timeZone=Asia/Kolkata"]) {
        assert.equal((await save({ date: "2026-11-17", steps: 1 }, query)).status, 400);
    }
    assert.deepEqual(state.calls, []);
});

test("owned ID updates only its record and can move to a free historical date", async () => {
    state.rows = [record("owned", "2026-11-17")];
    const response = await save({ id: "owned", date: "2026-11-16", steps: 300 });
    assert.equal(response.status, 200);
    assert.equal(response.body.log.id, "owned");
    assert.equal(response.body.log.date, "2026-11-16");
    assert.equal(response.body.log.steps, 300);
});

test("unknown and foreign IDs return identical 404s without date fallback or writes", async () => {
    state.rows = [record("owned", "2026-11-17"), record("foreign", "2026-11-16", "another-owner")];
    const baseline = JSON.stringify(state.rows);
    let expected;
    for (const id of ["missing", "foreign"]) {
        for (const date of ["2026-11-17", "2026-11-15"]) {
            const response = await save({ id, date, steps: 10 });
            assert.equal(response.status, 404);
            expected ??= response.body;
            assert.deepEqual(response.body, expected);
        }
    }
    assert.ok(state.calls.every(([operation]) => operation === "id"));
    assert.equal(state.writes, 0);
    assert.equal(JSON.stringify(state.rows), baseline);
});

test("without ID, an existing owned date is updated and a new date is created", async () => {
    state.rows = [record("owned", "2026-11-17"), record("foreign", "2026-11-16", "another-owner")];
    assert.equal((await save({ date: "2026-11-17", steps: 12 })).body.log.id, "owned");
    assert.equal((await save({ date: "2026-11-16", steps: 13 })).body.log.id, "created");
    assert.equal(state.rows.find(row => row.id === "foreign").steps, 0);
});

test("an owned ID cannot move onto another owned record's date", async () => {
    state.rows = [record("first", "2026-11-17"), record("second", "2026-11-16")];
    const response = await save({ id: "first", date: "2026-11-16", steps: 20 });
    assert.equal(response.status, 409);
    assert.equal(response.body.error, "DUPLICATE_DATE");
    assert.equal(state.writes, 0);
    assert.equal((await save({ id: "first", date: "2026-11-17", steps: 20 })).status, 200);
});

test("authentication and mutation-origin checks still precede data access", async () => {
    state.session = null;
    assert.equal((await save({ date: "2026-11-17", steps: 1 })).status, 401);
    state.session = { user: { id: owner } };
    assert.equal((await save({ date: "2026-11-17", steps: 1 }, "timeZone=UTC", { Origin: "https://untrusted.invalid" })).status, 403);
    assert.deepEqual(state.calls, []);
});

test("latest widgets, trend, recent logs and summary exclude future readings across viewer date boundaries", async () => {
    const rows = [record("old", "2026-11-16"), record("today", "2026-11-17"), record("utc-today", "2026-11-18"), record("future", "2026-11-19")];
    const calls = [];
    const matches = (row, where) => row.userId === where.userId && Object.entries(where).every(([field, condition]) => {
        if (field === "date") return (!condition.lt || row.date < condition.lt) && (!condition.lte || row.date <= condition.lte) && (!condition.gte || row.date >= condition.gte);
        if (typeof condition !== "object") return true;
        return condition.not === null ? row[field] != null : row[field] > condition.gt;
    });
    const client = { healthTargets: { findUnique: async () => null }, healthLog: {
        async findUnique({ where: { userId_date } }) { return rows.find(row => row.userId === userId_date.userId && +row.date === +userId_date.date) ?? null; },
        async findFirst({ where }) {
            calls.push(where);
            assert.equal(where.userId, owner);
            assert.ok(where.date.lt || where.date.lte);
            return rows.filter(row => matches(row, where)).sort((a, b) => b.date - a.date)[0] ?? null;
        },
        async findMany({ where }) { calls.push(where); return rows.filter(row => matches(row, where)); },
    } };
    for (const zone of ["America/Los_Angeles", "Asia/Kolkata"]) {
        const today = viewerCalendarDate(zone, instant);
        const measurements = await dashboardWidgetReaders.measurements(client, owner, today);
        assert.ok(measurements.logs.length > 0);
        assert.ok(measurements.logs.every(row => row.date <= today));
        assert.equal(measurements.logs[0].steps, 0);
        for (const reader of ["weightTrend", "recentHealth"]) {
            assert.ok((await dashboardWidgetReaders[reader](client, owner, today)).every(row => row.date <= today));
        }
        const summary = await readHealthSummary(client, owner, today, "2026-11-01");
        assert.equal(summary.todayMeasures.steps, 0);
        assert.ok(summary.highlights.every(row => row.date <= today));
    }
    assert.ok(calls.length > 0);
    // Exercise the existing summary fallback path as well as today's values.
    rows.forEach(row => { row.steps = null; row.sleepMinutes = null; row.weightKg = null; });
    rows[0].steps = 0;
    const summary = await readHealthSummary(client, owner, "2026-11-17", "2026-11-01");
    assert.deepEqual(summary.highlights, [{ key: "steps", value: 0, date: "2026-11-16" }]);
});
