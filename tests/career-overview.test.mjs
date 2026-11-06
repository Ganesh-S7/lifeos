import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
const { readCareerOverview } = await import("../src/features/career/server/overview-service.ts");
const statuses = ["INTERESTED", "APPLIED", "SCREENING", "INTERVIEW", "OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN", "NO_RESPONSE"];
const now = new Date("2026-11-05T18:30:00Z");
function fixture(empty = false) {
    const calls = [];
    const capture = (model, method, result) => async (query) => { calls.push({ model, method, query }); return typeof result === "function" ? result(query) : result; };
    return { calls, client: {
        careerApplication: {
            groupBy: capture("application", "groupBy", empty ? [] : statuses.map((status) => ({ status, _count: { _all: 2 } }))),
            count: capture("application", "count", empty ? 0 : 3),
            findMany: capture("application", "findMany", (query) => query.select.createdAt && !empty ? [{ id: "a", company: "Fixture", role: "Engineer", createdAt: new Date("2026-11-05T00:00:00Z") }] : []),
        },
        careerInterview: { count: capture("interview", "count", empty ? 0 : 6), findMany: capture("interview", "findMany", empty ? [] : [{
            id: "round", applicationId: "a", roundNumber: 1, title: "Screen", interviewType: "HR", status: "SCHEDULED",
            scheduledAt: now, timeZone: "UTC", createdAt: now, updatedAt: now, interviewerName: null, meetingUrl: null,
            preparationNotes: null, questionsAsked: null, feedback: null, application: { id: "a", company: "Fixture", role: "Engineer" },
        }]) },
        careerApplicationStatusHistory: { findMany: capture("history", "findMany", empty ? [] : [{ id: "change", application: { id: "a", company: "Fixture", role: "Engineer" }, changedAt: now, fromStatus: "APPLIED", toStatus: "SCREENING" }]) },
    } };
}
test("overview aggregates all statuses and exact totals without unbounded application loads", async () => {
    const { client, calls } = fixture();
    const result = await readCareerOverview(client, "owner", "Asia/Kolkata", now);
    assert.deepEqual(Object.keys(result.statusCounts), statuses);
    assert.deepEqual(Object.values(result.statusCounts), Array(9).fill(2));
    assert.equal(result.activeApplicationCount, 18); assert.equal(result.inProgressCount, 6); assert.equal(result.offerCount, 2);
    assert.equal(result.upcomingInterviewCount, 6);
    assert.equal(result.interviews[0].viewerDate, "2026-11-06");
    assert.equal(result.interviews[0].scheduledAt, now.toISOString());
    for (const { model, method, query } of calls) {
        assert.deepEqual(model === "application" ? { userId: query.where.userId, archivedAt: query.where.archivedAt } : query.where.application, { userId: "owner", archivedAt: null });
        if (method === "findMany") assert.ok(query.take <= 6);
    }
    const interview = calls.find((c) => c.model === "interview").query;
    assert.equal(interview.where.status, "SCHEDULED"); assert.equal(interview.where.scheduledAt.gte, now);
    assert.deepEqual(result.activity.map(({ kind }) => kind), ["STATUS_CHANGED", "CREATED"]);
    assert.equal(calls.find((c) => c.model === "history").query.where.fromStatus.not, null);
});
test("follow-up buckets use viewer calendar midnight at the Kolkata/UTC boundary", async () => {
    for (const [zone, date] of [["Asia/Kolkata", "2026-11-06"], ["UTC", "2026-11-05"]]) {
        const { client, calls } = fixture();
        const result = await readCareerOverview(client, "owner", zone, now);
        assert.equal(result.today, date);
        const counts = calls.filter((c) => c.method === "count" && c.model === "application");
        assert.deepEqual(counts.map((c) => c.query.where.nextFollowUpOn), [{ lt: new Date(date + "T00:00:00Z") }, new Date(date + "T00:00:00Z"), { gt: new Date(date + "T00:00:00Z") }]);
        assert.deepEqual(result.followUps.map(({ view, count }) => [view, count]), [["OVERDUE", 3], ["TODAY", 3], ["UPCOMING", 3]]);
    }
});
test("empty overview returns all nine zero counts and bounded empty sections", async () => {
    const result = await readCareerOverview(fixture(true).client, "owner", "UTC", now);
    assert.equal(result.activeApplicationCount, 0); assert.equal(result.upcomingInterviewCount, 0);
    assert.deepEqual(Object.values(result.statusCounts), Array(9).fill(0));
    assert.deepEqual(result.activity, []); assert.deepEqual(result.interviews, []);
});

const boundary = { session: null, client: fixture(true).client };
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
