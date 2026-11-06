import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
const { readCareerOverview } = await import("../src/features/career/server/overview-service.ts");
const statuses = ["INTERESTED", "APPLIED", "SCREENING", "INTERVIEW", "OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN", "NO_RESPONSE"];
const now = new Date("2026-11-05T18:30:00Z");
const date = (day) => day === null ? null : new Date(`${day}T00:00:00Z`);
const row = (id, status = "APPLIED", appliedOn = "2026-11-06", extra = {}) => ({ id, status, appliedOn: date(appliedOn),
    company: "Fixture", role: "Engineer", userId: "owner", archivedAt: null, updatedAt: now, createdAt: now, ...extra });
function fixture(rows = []) {
    const calls = [];
    const owned = (where) => rows.filter((r) => r.userId === where.userId && r.archivedAt === where.archivedAt &&
        (!where.appliedOn || (r.appliedOn && r.appliedOn >= where.appliedOn.gte && r.appliedOn <= where.appliedOn.lte)));
    return { calls, client: { careerApplication: {
        async groupBy(query) {
            calls.push({ method: "groupBy", query });
            const field = query.by[0]; const groups = new Map();
            for (const r of owned(query.where)) { const value = field === "appliedOn" ? r[field].toISOString().slice(0, 10) : r[field]; groups.set(value, (groups.get(value) ?? 0) + 1); }
            return [...groups].map(([value, count]) => ({ [field]: field === "appliedOn" ? date(value) : value, _count: { _all: count } }));
        },
        async findMany(query) {
            calls.push({ method: "findMany", query });
            return owned(query.where).sort((a, b) => b.updatedAt - a.updatedAt || b.id.localeCompare(a.id)).slice(0, query.take);
        },
    } } };
}

test("overview uses all nine statuses, existing closed semantics, response applications and exact outcomes", async () => {
    const { client, calls } = fixture(statuses.map((status, i) => row(String(i), status, i === 0 ? null : "2026-11-06")));
    const result = await readCareerOverview(client, "owner", "Asia/Kolkata", now);
    assert.deepEqual(Object.keys(result.statusCounts), statuses);
    assert.deepEqual(Object.values(result.statusCounts), Array(9).fill(1));
    assert.equal(result.totalTrackedCount, 9); assert.equal(result.activeApplicationCount, 5);
    assert.equal(result.responseApplicationCount, 5); assert.equal(result.appliedTodayCount, 8);
    assert.deepEqual(result.outcomeCounts, { ACCEPTED: 1, REJECTED: 1, WITHDRAWN: 1, NO_RESPONSE: 1 });
    assert.equal(result.recentApplications.length, 5);
    assert.deepEqual(result.recentApplications.map(r => r.id), ["8", "7", "6", "5", "4"]);
    assert.equal(result.recentApplications[0].appliedOn, "2026-11-06");
    assert.equal(calls.length, 3);
    for (const { method, query } of calls) {
        assert.deepEqual({ userId: query.where.userId, archivedAt: query.where.archivedAt }, { userId: "owner", archivedAt: null });
        if (method === "findMany") { assert.equal(query.take, 5); assert.deepEqual(query.orderBy, [{ updatedAt: "desc" }, { id: "desc" }]); }
    }
    assert.equal("interviews" in result, false); assert.equal("followUps" in result, false);
});

test("Applied Today and all four trend ranges use real applied dates, fill zero days and exclude future and missing dates", async () => {
    const { client } = fixture([
        row("a"), row("b", "INTERESTED", null), row("c", "APPLIED", "2026-11-05"),
        row("d", "APPLIED", "2026-10-30"), row("e", "APPLIED", "2026-10-23"), row("f", "APPLIED", "2026-10-07"),
        row("g", "APPLIED", "2026-09-08"), row("h", "APPLIED", "2026-09-07"), row("i", "APPLIED", "2026-11-07"),
    ]);
    const result = await readCareerOverview(client, "owner", "Asia/Kolkata", now);
    assert.equal(result.appliedTodayCount, 1);
    assert.equal(result.trend.length, 60); assert.equal(result.trend[0].date, "2026-09-08"); assert.equal(result.trend.at(-1).date, "2026-11-06");
    for (const [days, total] of [[7, 2], [15, 4], [30, 4], [60, 6]]) {
        const trend = result.trend.slice(-days);
        assert.equal(trend.length, days); assert.equal(trend.reduce((sum, d) => sum + d.count, 0), total);
        assert.ok(trend.some(day => day.count === 0));
        for (let i = 1; i < trend.length; i++) assert.equal(date(trend[i].date) - date(trend[i - 1].date), 86400000);
    }
    const interested = await readCareerOverview(fixture([row("saved", "INTERESTED", null)]).client, "owner", "UTC", now);
    assert.equal(interested.appliedTodayCount, 0); assert.ok(interested.trend.every(day => day.count === 0));
});

test("today follows the viewer timezone while MySQL DATE groups never shift", async () => {
    const rows = [row("today-utc", "APPLIED", "2026-11-05"), row("today-kolkata", "APPLIED", "2026-11-06"), row("second", "APPLIED", "2026-11-06")];
    const kolkata = await readCareerOverview(fixture(rows).client, "owner", "Asia/Kolkata", now);
    const utc = await readCareerOverview(fixture(rows).client, "owner", "UTC", now);
    assert.equal(kolkata.today, "2026-11-06"); assert.equal(kolkata.appliedTodayCount, 2);
    assert.equal(utc.today, "2026-11-05"); assert.equal(utc.appliedTodayCount, 1);
    assert.equal(kolkata.trend.find(d => d.date === "2026-11-05").count, 1);
    assert.equal(utc.trend.some(d => d.date === "2026-11-06"), false);
    for (const [instant, expected] of [["2028-03-01T00:10:00Z", "2028-03-01"], ["2027-01-01T00:10:00Z", "2027-01-01"]]) {
        const output = await readCareerOverview(fixture().client, "owner", "UTC", new Date(instant));
        assert.equal(output.trend.at(-1).date, expected); assert.equal(output.trend.length, 60);
    }
});

test("all sections exclude archived and foreign data; recent records use update time", async () => {
    const result = await readCareerOverview(fixture([
        row("newer", "OFFER", null, { updatedAt: new Date("2026-11-06T00:00:00Z") }), row("old"),
        row("archived", "ACCEPTED", "2026-11-06", { archivedAt: now }), row("foreign", "REJECTED", "2026-11-06", { userId: "other" }),
    ]).client, "owner", "Asia/Kolkata", now);
    assert.equal(result.totalTrackedCount, 2); assert.equal(result.activeApplicationCount, 2); assert.equal(result.responseApplicationCount, 1);
    assert.equal(result.appliedTodayCount, 1); assert.equal(result.statusCounts.ACCEPTED, 0); assert.equal(result.statusCounts.REJECTED, 0);
    assert.deepEqual(result.recentApplications.map(r => r.id), ["newer", "old"]); assert.equal(result.recentApplications[0].appliedOn, null);
});

test("empty overview returns nine zero statuses, zero outcomes and a continuous empty trend", async () => {
    const result = await readCareerOverview(fixture().client, "owner", "UTC", now);
    for (const key of ["totalTrackedCount", "appliedTodayCount", "activeApplicationCount", "responseApplicationCount"]) assert.equal(result[key], 0);
    assert.deepEqual(Object.values(result.statusCounts), Array(9).fill(0)); assert.deepEqual(Object.values(result.outcomeCounts), Array(4).fill(0));
    assert.deepEqual(result.recentApplications, []); assert.equal(result.trend.length, 60); assert.ok(result.trend.every(day => day.count === 0));
});

const boundary = { session: null, client: fixture().client };
globalThis[Symbol.for("lifeos.overview-test")] = boundary;
const ref = 'globalThis[Symbol.for("lifeos.overview-test")]';
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    const source = specifier === "@/lib/auth" ? `export const auth={api:{getSession:()=>${ref}.session}};` : specifier === "@/lib/prisma" ? `export const prisma=${ref}.client;` : null;
    if (source) return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
    if (specifier.startsWith("@/")) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return nextResolve(specifier, context);
} });
const { GET } = await import("../src/app/api/career/route.ts");
test("overview endpoint authenticates, rejects ownership injection and validates IANA zones", async (t) => {
    t.after(() => { hooks.deregister(); delete globalThis[Symbol.for("lifeos.overview-test")]; });
    const call = (query) => GET(new Request(`http://localhost/api/career?${query}`));
    assert.equal((await call("timeZone=UTC")).status, 401);
    boundary.session = { user: { id: "owned-user" } };
    for (const query of ["", "timeZone=Invalid/Zone", "timeZone=UTC&userId=foreign"]) assert.equal((await call(query)).status, 400);
    const response = await call("timeZone=Asia/Kolkata");
    assert.equal(response.status, 200); assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    t.mock.method(console, "error", () => {});
    t.mock.method(boundary.client.careerApplication, "groupBy", async () => { throw Error("synthetic failure"); });
    assert.equal((await call("timeZone=UTC")).status, 500);
});
