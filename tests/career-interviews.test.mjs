import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import test from "node:test";
const {
    possibleInterviewInstants, interviewLocalTime, interviewDayStart, formatInterviewTime,
} = await import("../src/features/career/utils/interview-time.ts");
const { careerInterviewRequestSchema } = await import("../src/features/career/schemas/career-request-schema.ts");
const { careerInterviewUpdateSchema, careerInterviewDeleteSchema, careerInterviewListSchema } =
    await import("../src/features/career/schemas/interview-schema.ts");
const { cancelInterview, removeErroneousInterview, saveInterview } = await import("../src/features/career/api/interview-api.ts");

const base = { roundNumber: 1, title: "Technical round", interviewType: "TECHNICAL", status: "SCHEDULED",
    scheduledAt: "2026-11-01T01:30:00-04:00", timeZone: "America/New_York" };

test("interview contracts reject ownership, invalid schedules, unsafe links and unconfirmed deletion", () => {
    assert.equal(careerInterviewRequestSchema.parse(base).scheduledAt, base.scheduledAt);
    for (const patch of [
        { userId: "foreign" }, { applicationId: "foreign" }, { id: "foreign" },
        { roundNumber: 0 }, { roundNumber: 1.5 }, { status: "scheduled" }, { interviewType: "PHONE" },
        { timeZone: "+05:30" }, { timeZone: "Invalid/Zone" }, { timeZone: null },
        { scheduledAt: null }, { scheduledAt: "2026-11-01T01:30:00" },
        { scheduledAt: "0000-01-01T00:00:00Z" }, { meetingUrl: "javascript:alert(1)" },
    ]) assert.equal(careerInterviewRequestSchema.safeParse({ ...base, ...patch }).success, false, JSON.stringify(patch));
    assert.equal(careerInterviewRequestSchema.parse({
        ...base, status: "PLANNED", scheduledAt: null, timeZone: null, feedback: null,
    }).feedback, null);
    assert.equal(careerInterviewUpdateSchema.safeParse(base).success, false);
    assert.equal(careerInterviewDeleteSchema.safeParse({ expectedUpdatedAt: "2026-11-06T00:00:00.000Z" }).success, false);
    assert.equal(careerInterviewDeleteSchema.safeParse({
        expectedUpdatedAt: "2026-11-06T00:00:00.000Z", confirmErroneousRemoval: false,
    }).success, false);
    assert.equal(careerInterviewListSchema.safeParse({ userId: "foreign" }).success, false);
    assert.equal(careerInterviewListSchema.safeParse({ from: "2026-11-02", to: "2026-11-01" }).success, false);
    assert.equal(careerInterviewListSchema.safeParse({ after: "invalid" }).success, false);
});

test("wall-time conversion handles DST gaps and both fold occurrences without guessing", () => {
    assert.deepEqual(possibleInterviewInstants("2026-03-08T02:30", "America/New_York"), []);
    assert.deepEqual(possibleInterviewInstants("2026-11-01T01:30", "America/New_York"), [
        "2026-11-01T05:30:00.000Z", "2026-11-01T06:30:00.000Z",
    ]);
    assert.deepEqual(possibleInterviewInstants("2026-10-04T02:15", "Australia/Lord_Howe"), []);
    assert.deepEqual(possibleInterviewInstants("2026-04-05T01:45", "Australia/Lord_Howe"), [
        "2026-04-04T14:45:00.000Z", "2026-04-04T15:15:00.000Z",
    ]);
    assert.deepEqual(possibleInterviewInstants("2026-11-06T10:15:30.123", "Asia/Kolkata"), ["2026-11-06T04:45:30.123Z"]);
    assert.equal(interviewLocalTime("2026-11-06T04:45:30.123Z", "Asia/Kolkata"), "2026-11-06T10:15:30.123");
    assert.deepEqual(possibleInterviewInstants("2026-02-30T12:00", "UTC"), []);
    assert.match(formatInterviewTime("2026-11-06T04:45:30.123Z", "Asia/Kolkata"), /10:15/);
});

test("day boundaries include DST-short and DST-long days and skip a nonexistent midnight", () => {
    const start = interviewDayStart("2026-11-01", "America/New_York");
    const end = interviewDayStart("2026-11-02", "America/New_York");
    assert.equal(start.toISOString(), "2026-11-01T04:00:00.000Z");
    assert.equal(end.getTime() - start.getTime(), 25 * 3_600_000);
    assert.equal(interviewDayStart("2026-03-09", "America/New_York") - interviewDayStart("2026-03-08", "America/New_York"), 23 * 3_600_000);
    assert.equal(interviewDayStart("2018-11-04", "America/Sao_Paulo").toISOString(), "2018-11-04T03:00:00.000Z");
    assert.equal(interviewDayStart("1000-01-01", "UTC").toISOString(), "1000-01-01T00:00:00.000Z");
    assert.equal(interviewDayStart("9999-12-31", "UTC").toISOString(), "9999-12-31T00:00:00.000Z");
});

test("interview client uses explicit scoped paths and versioned cancellation and confirmed deletion", async (t) => {
    const calls = [];
    const controller = new AbortController();
    t.mock.method(globalThis, "fetch", async (path, options) => {
        calls.push({ path, ...options, body: JSON.parse(options.body) });
        return Response.json({ success: true });
    });
    const interview = { ...base, id: "round/id", applicationId: "app/id", updatedAt: "2026-11-06T00:00:00.000Z",
        preparationNotes: "Prepare", questionsAsked: "Question", feedback: "Feedback", interviewerName: null, meetingUrl: null };
    await saveInterview("app/id", base, controller.signal);
    await cancelInterview(interview, controller.signal);
    await removeErroneousInterview("app/id", interview, controller.signal);
    assert.equal(calls[0].path, "/api/career/applications/app%2Fid/interviews");
    assert.equal(calls[0].method, "POST");
    assert.equal(calls[1].path, "/api/career/applications/app%2Fid/interviews/round%2Fid");
    assert.equal(calls[1].body.status, "CANCELLED");
    assert.equal(calls[1].body.expectedUpdatedAt, interview.updatedAt);
    assert.equal(calls[1].body.feedback, "Feedback");
    assert.equal(calls[2].method, "DELETE");
    assert.equal(calls[2].body.confirmErroneousRemoval, true);
    assert.ok(calls.every(({ signal, credentials }) => signal === controller.signal && credentials === "same-origin"));
});
