import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import test from "node:test";
const { careerFollowUpSaveSchema: save, careerFollowUpClearSchema: clear, careerFollowUpListSchema: list } =
    await import("../src/features/career/schemas/follow-up-schema.ts");
const { followUpToday, followUpBucket } = await import("../src/features/career/utils/follow-up-date.ts");
const { saveFollowUp } = await import("../src/features/career/api/follow-up-api.ts");
const { isNavigationActive, resolveBreadcrumbs } = await import("../src/lib/navigation.ts");
const token = "2026-11-06T00:00:00.000Z";
const base = { nextFollowUpOn: "2028-02-29", expectedUpdatedAt: token, followUpNote: " Reply " };

test("follow-up contracts validate real dates, strict ownership boundaries and concurrency tokens", () => {
    assert.equal(save.parse(base).followUpNote, "Reply");
    assert.equal(save.parse({ ...base, followUpNote: null }).followUpNote, null);
    for (const patch of [{ nextFollowUpOn: "2026-02-29" }, { nextFollowUpOn: "2026-04-31" },
        { nextFollowUpOn: "2026-00-10" }, { nextFollowUpOn: "2026-11-06T00:00:00Z" },
        { nextFollowUpOn: null }, { nextFollowUpOn: "0999-12-31" }, { expectedUpdatedAt: undefined },
        { expectedUpdatedAt: "2026-11-06" }, { userId: "foreign" }, { applicationId: "foreign" },
        { archivedAt: null }, { followUpNote: "x".repeat(10001) }]) {
        assert.equal(save.safeParse({ ...base, ...patch }).success, false, JSON.stringify(patch).slice(0, 150));
    }
    assert.deepEqual(clear.parse({ expectedUpdatedAt: token }), { expectedUpdatedAt: token });
    assert.equal(clear.safeParse({ expectedUpdatedAt: token, userId: "foreign" }).success, false);
    assert.equal(clear.safeParse(base).success, false);
    for (const query of [{}, { timeZone: "+05:30" }, { timeZone: "Invalid/Zone" },
        { timeZone: "UTC", userId: "foreign" }, { timeZone: "UTC", view: "today" },
        { timeZone: "UTC", limit: "101" }, { timeZone: "UTC", after: "broken" },
        { timeZone: "UTC", after: JSON.stringify({ date: "2026-02-30", id: "a" }) }]) {
        assert.equal(list.safeParse(query).success, false);
    }
    assert.equal(list.parse({ timeZone: "Asia/Kolkata" }).view, "ALL");
});

test("calendar buckets respect Kolkata midnight and do not shift stored dates with timezone", () => {
    assert.equal(followUpToday("Asia/Kolkata", new Date("2026-11-05T18:29:59.999Z")), "2026-11-05");
    assert.equal(followUpToday("Asia/Kolkata", new Date("2026-11-05T18:30:00Z")), "2026-11-06");
    assert.equal(followUpToday("America/New_York", new Date("2026-11-06T00:30:00Z")), "2026-11-05");
    assert.equal(followUpToday("Pacific/Kiritimati", new Date("2026-11-06T12:00:00Z")), "2026-11-07");
    for (const date of ["2026-11-01T05:30:00Z", "2026-11-01T06:30:00Z"]) {
        assert.equal(followUpToday("America/New_York", new Date(date)), "2026-11-01");
    }
    assert.deepEqual(["2026-11-05", "2026-11-06", "2026-11-07"].map((date) => followUpBucket(date, "2026-11-06")), ["OVERDUE", "TODAY", "UPCOMING"]);
});

test("follow-up client sends scoped versioned schedule and clear requests without retries", async (t) => {
    const calls = [];
    t.mock.method(globalThis, "fetch", async (path, options) => {
        calls.push({ path, ...options, body: JSON.parse(options.body) });
        return Response.json({ application: {} });
    });
    const signal = new AbortController().signal;
    await saveFollowUp("app/id", base, signal);
    await saveFollowUp("app/id", { expectedUpdatedAt: token }, signal);
    assert.deepEqual(calls.map(({ method }) => method), ["PUT", "DELETE"]);
    assert.ok(calls.every((call) => call.path === "/api/career/applications/app%2Fid/follow-up" && call.signal === signal && call.credentials === "same-origin"));
    assert.deepEqual(calls[1].body, { expectedUpdatedAt: token });
});

test("follow-up navigation retains the Career highlight and correct breadcrumbs", () => {
    assert.equal(isNavigationActive("/career/follow-ups", "/career/applications"), true);
    assert.deepEqual(resolveBreadcrumbs("/career/follow-ups").map(({ label }) => label), ["Career", "Follow-ups"]);
});
