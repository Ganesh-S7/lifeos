import "./helpers/register-typescript.mjs";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { sameOriginHeaders } from "./helpers/mutation-request.mjs";

test("interview APIs and services persist safely on local MySQL", {
    skip: process.env.LIFEOS_TEST_MYSQL_CAREER !== "1", timeout: 60_000,
}, async (t) => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    assert.ok(url.protocol === "mysql:" && url.hostname === "localhost" && (url.port || "3306") === "3306" &&
        url.pathname === "/lifeos" && !url.search && !url.hash && process.env.NODE_ENV !== "production");
    for (const { address } of await lookup("localhost", { all: true })) assert.ok(["127.0.0.1", "::1"].includes(address));
    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { databaseAdapterOptions } = await import("../src/lib/server/database-config.ts");
    const { createCareerApplication } = await import("../src/features/career/server/application-service.ts");
    const { careerApplicationCreateSchema } = await import("../src/features/career/schemas/career-request-schema.ts");
    const { careerInterviewListSchema } = await import("../src/features/career/schemas/interview-schema.ts");
    const { mutateCareerInterview, readCareerInterviews } = await import("../src/features/career/server/interview-service.ts");
    const [writer, reader] = [0, 1].map(() => new PrismaClient({ adapter: new PrismaMariaDb(databaseAdapterOptions()) }));
    const owners = [];
    const key = Symbol.for("lifeos.interview-mysql");
    const boundary = { session: null, client: writer };
    globalThis[key] = boundary;
    const ref = 'globalThis[Symbol.for("lifeos.interview-mysql")]';
    const hooks = registerHooks({
        resolve(specifier, context, nextResolve) {
            const mock = specifier === "@/lib/auth" ? `export const auth = {api:{getSession:()=>${ref}.session}};`
                : specifier === "@/lib/prisma" ? `export const prisma = ${ref}.client;` : null;
            if (mock) return { url: `data:text/javascript,${encodeURIComponent(mock)}`, shortCircuit: true };
            if (specifier.startsWith("@/")) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
            return nextResolve(specifier, context);
        },
    });
    t.after(async () => {
        hooks.deregister();
        delete globalThis[key];
        try {
            for (const { id, email } of owners) {
                await writer.user.deleteMany({ where: { id, email } });
                assert.equal(await writer.careerInterview.count({ where: { application: { userId: id } } }), 0);
            }
        } finally { await Promise.all([writer.$disconnect(), reader.$disconnect()]); }
    });
    for (const name of ["Interview owner", "Other interview owner"]) {
        const id = `interview-test-${randomUUID()}`, email = `${id}@example.invalid`;
        await writer.user.create({ data: { id, email, name } });
        owners.push({ id, email });
    }
    const [owner, other] = owners.map(({ id }) => id);
    const createApp = (userId, company = "Interview %_ Fixture") =>
        createCareerApplication(writer, userId, careerApplicationCreateSchema.parse({ company, role: "Engineer" }));
    const application = await createApp(owner);
    const sibling = await createApp(owner);
    const foreign = await createApp(other);
    const collection = await import("../src/app/api/career/applications/[id]/interviews/route.ts");
    const record = await import("../src/app/api/career/applications/[id]/interviews/[interviewId]/route.ts");
    const overview = await import("../src/app/api/career/interviews/route.ts");
    const base = { roundNumber: 1, title: "Technical", interviewType: "TECHNICAL", status: "SCHEDULED",
        scheduledAt: "2026-11-01T01:30:00-04:00", timeZone: "America/New_York",
        preparationNotes: "Prepare algorithms", questionsAsked: "Explain a tradeoff", feedback: "Good discussion" };
    async function call(method, body, applicationId = application.id, interviewId, headers = sameOriginHeaders()) {
        const root = `http://localhost/api/career/applications/${applicationId}/interviews`;
        const route = method === "POST" ? collection : record;
        const response = await route[method](new Request(interviewId ? `${root}/${interviewId}` : root, {
            method, headers, body: JSON.stringify(body),
        }), { params: Promise.resolve({ id: applicationId, interviewId }) });
        assert.equal(response.headers.get("Cache-Control"), "private, no-store");
        return { status: response.status, body: await response.json() };
    }
    async function get(query) {
        const response = await overview.GET(new Request(`http://localhost/api/career/interviews?${new URLSearchParams(query)}`));
        return { status: response.status, body: await response.json() };
    }
    const edit = (row, patch = {}) => ({
        ...base, roundNumber: row.roundNumber, scheduledAt: row.scheduledAt, timeZone: row.timeZone,
        status: row.status, expectedUpdatedAt: row.updatedAt, ...patch,
    });
    let round;

    await t.test("every endpoint requires a session and mutation origin and rejects injected ownership", async () => {
        assert.equal((await get({})).status, 401);
        for (const method of ["POST", "PUT", "DELETE"]) assert.equal((await call(method, base, application.id, "missing")).status, 401);
        boundary.session = { user: { id: owner } };
        for (const method of ["POST", "PUT", "DELETE"]) {
            assert.equal((await call(method, base, application.id, "missing", { Origin: "https://foreign.example" })).status, 403);
        }
        assert.equal((await call("POST", { ...base, userId: other })).status, 400);
        assert.equal((await call("POST", { ...base, applicationId: foreign.id })).status, 400);
        assert.equal((await get({ userId: other })).status, 400);
    });

    await t.test("creation preserves notes and UTC instant while leaving application status and history unchanged", async () => {
        const created = await call("POST", base);
        assert.equal(created.status, 201);
        round = created.body.interview;
        assert.equal(round.scheduledAt, "2026-11-01T05:30:00.000Z");
        assert.equal(round.timeZone, "America/New_York");
        assert.equal(round.preparationNotes, base.preparationNotes);
        const parent = await reader.careerApplication.findUnique({ where: { id: application.id }, include: { statusHistory: true } });
        assert.equal(parent.status, "INTERESTED");
        assert.equal(parent.statusVersion, 0);
        assert.equal(parent.statusHistory.length, 1);
    });

    await t.test("foreign and mismatched application/interview combinations always return 404", async () => {
        assert.equal((await call("POST", base, foreign.id)).status, 404);
        assert.equal((await call("POST", base, "missing")).status, 404);
        for (const method of ["PUT", "DELETE"]) {
            const body = method === "PUT" ? edit(round) : { expectedUpdatedAt: round.updatedAt, confirmErroneousRemoval: true };
            for (const parent of [foreign.id, sibling.id, "missing"]) {
                assert.equal((await call(method, body, parent, round.id)).status, 404);
            }
            assert.equal((await call(method, body, application.id, "missing")).status, 404);
        }
        boundary.session = { user: { id: other } };
        assert.equal((await call("PUT", edit(round), application.id, round.id)).status, 404);
        assert.deepEqual((await get({ view: "all", applicationId: application.id })).body.interviews, []);
        boundary.session = { user: { id: owner } };
    });

    await t.test("duplicate and concurrently submitted rounds return 409 without duplicate rows", async () => {
        const duplicate = await call("POST", base);
        assert.equal(duplicate.status, 409);
        assert.equal(duplicate.body.error, "DUPLICATE_ROUND");
        const attempts = await Promise.all([call("POST", { ...base, roundNumber: 2 }), call("POST", { ...base, roundNumber: 2 })]);
        assert.deepEqual(attempts.map(({ status }) => status).sort(), [201, 409]);
        assert.equal(await reader.careerInterview.count({ where: { applicationId: application.id, roundNumber: 2 } }), 1);
    });

    await t.test("rescheduling can choose the later DST occurrence and cancellation preserves content", async () => {
        const rescheduled = await call("PUT", edit(round, { scheduledAt: "2026-11-01T01:30:00-05:00" }), application.id, round.id);
        assert.equal(rescheduled.status, 200);
        assert.equal(rescheduled.body.interview.scheduledAt, "2026-11-01T06:30:00.000Z");
        round = rescheduled.body.interview;
        const cancelled = await call("PUT", edit(round, { status: "CANCELLED" }), application.id, round.id);
        assert.equal(cancelled.status, 200);
        round = cancelled.body.interview;
        assert.equal(round.feedback, base.feedback);
        assert.equal(round.questionsAsked, base.questionsAsked);
        assert.equal(round.status, "CANCELLED");
        assert.equal((await call("DELETE", { expectedUpdatedAt: round.updatedAt, confirmErroneousRemoval: true }, application.id, round.id)).status, 409);
        const cleared = await call("PUT", edit(round, { preparationNotes: null, questionsAsked: null, feedback: null }), application.id, round.id);
        assert.equal(cleared.status, 200);
        round = cleared.body.interview;
        assert.equal(round.preparationNotes, null);
        assert.equal(round.feedback, null);
    });

    await t.test("completed rows remain completed, preserve notes and cannot be deleted or converted back to planned", async () => {
        const created = (await call("POST", { ...base, roundNumber: 3 })).body.interview;
        const completed = await call("PUT", edit(created, { status: "COMPLETED", feedback: "Completed feedback" }), application.id, created.id);
        assert.equal(completed.status, 200);
        const row = completed.body.interview;
        assert.equal((await call("DELETE", { expectedUpdatedAt: row.updatedAt, confirmErroneousRemoval: true }, application.id, row.id)).status, 409);
        assert.equal((await call("PUT", edit(row, { status: "PLANNED" }), application.id, row.id)).status, 409);
        const notes = await call("PUT", edit(row, { feedback: "Edited completed feedback" }), application.id, row.id);
        assert.equal(notes.status, 200);
        assert.equal(notes.body.interview.status, "COMPLETED");
        assert.equal(notes.body.interview.feedback, "Edited completed feedback");
    });

    await t.test("erroneous planned round removal requires explicit confirmation and scopes the deletion", async () => {
        const planned = (await call("POST", { ...base, roundNumber: 4, status: "PLANNED", scheduledAt: null, timeZone: null })).body.interview;
        assert.equal((await call("DELETE", { expectedUpdatedAt: planned.updatedAt }, application.id, planned.id)).status, 400);
        assert.equal((await call("DELETE", { expectedUpdatedAt: planned.updatedAt, confirmErroneousRemoval: true }, application.id, planned.id)).status, 200);
        assert.equal(await reader.careerInterview.count({ where: { id: planned.id } }), 0);
    });

    await t.test("concurrent edits have one winner and stale writes and duplicate-number edits leave the stored row consistent", async () => {
        const created = (await call("POST", { ...base, roundNumber: 5 })).body.interview;
        const outcomes = await Promise.allSettled([writer, reader].map((client, index) =>
            mutateCareerInterview(client, owner, application.id, {
                kind: "update", id: created.id, input: edit(created, { feedback: `Concurrent feedback ${index}` }),
            })));
        assert.equal(outcomes.filter(({ status }) => status === "fulfilled").length, 1);
        assert.equal(outcomes.find(({ status }) => status === "rejected").reason.code, "CONCURRENT_MODIFICATION");
        const winner = outcomes.find(({ status }) => status === "fulfilled").value.interview;
        assert.equal((await reader.careerInterview.findUnique({ where: { id: created.id } })).feedback, winner.feedback);
        assert.equal((await call("PUT", edit(created), application.id, created.id)).status, 409);
        const duplicate = await call("PUT", edit(winner, { roundNumber: 2, feedback: "Must roll back" }), application.id, created.id);
        assert.equal(duplicate.status, 409);
        assert.equal(duplicate.body.error, "DUPLICATE_ROUND");
        assert.equal((await reader.careerInterview.findUnique({ where: { id: created.id } })).feedback, winner.feedback);
    });

    await t.test("archive blocks mutations while overview retains owned completed/cancelled history", async () => {
        await writer.careerApplication.update({ where: { id: application.id }, data: { archivedAt: new Date() } });
        assert.equal((await call("POST", { ...base, roundNumber: 6 })).status, 409);
        assert.equal((await call("PUT", edit(round), application.id, round.id)).status, 409);
        const completed = await get({ view: "completed", applicationId: application.id });
        assert.ok(completed.body.interviews.length > 0);
        assert.ok(completed.body.interviews.every(({ application }) => application.archivedAt !== null));
        await writer.careerApplication.update({ where: { id: application.id }, data: { archivedAt: null } });
    });

    await t.test("a competing completion and erroneous removal cannot delete a committed completed round", async () => {
        const planned = (await call("POST", { ...base, roundNumber: 6, status: "PLANNED", scheduledAt: null, timeZone: null })).body.interview;
        const results = await Promise.allSettled([
            mutateCareerInterview(writer, owner, application.id, { kind: "update", id: planned.id, input: edit(planned, { status: "COMPLETED" }) }),
            mutateCareerInterview(reader, owner, application.id, { kind: "delete", id: planned.id, input: {
                expectedUpdatedAt: planned.updatedAt, confirmErroneousRemoval: true,
            } }),
        ]);
        assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
        assert.ok([404, 409].includes(results.find(({ status }) => status === "rejected").reason.status));
        const winner = results.find(({ status }) => status === "fulfilled").value;
        const persisted = await reader.careerInterview.findUnique({ where: { id: planned.id } });
        if (winner.interview) assert.equal(persisted.status, "COMPLETED");
        else assert.equal(persisted, null);
    });

    await t.test("date filters and Today use DST-aware day boundaries in the chosen zone", async () => {
        const parent = await createApp(owner, "Date filter fixture");
        const times = ["2026-11-01T00:30:00-04:00", "2026-11-01T23:30:00-05:00", "2026-11-02T00:10:00-05:00"];
        for (let i = 0; i < times.length; i++) await call("POST", { ...base, roundNumber: i + 1, scheduledAt: times[i] }, parent.id);
        const query = { view: "all", applicationId: parent.id, from: "2026-11-01", to: "2026-11-01", timeZone: "America/New_York", interviewType: "TECHNICAL" };
        const dates = await get(query);
        assert.equal(dates.status, 200);
        assert.equal(dates.body.interviews.length, 2);
        const today = await readCareerInterviews(reader, owner, careerInterviewListSchema.parse({
            view: "today", applicationId: parent.id, timeZone: "America/New_York",
        }), new Date("2026-11-01T12:00:00Z"));
        assert.equal(today.interviews.length, 2);
        const cancelled = await get({ view: "cancelled", company: "%_" });
        assert.ok(cancelled.body.interviews.some(({ id }) => id === round.id));
        assert.equal((await get({ ...query, from: "2026-11-02", to: "2026-11-01" })).status, 400);
    });

    await t.test("bounded cursor pagination is deterministic for tied times and unscheduled rounds", async () => {
        const parent = await createApp(owner, "Pagination fixture");
        await writer.careerInterview.createMany({ data: Array.from({ length: 13 }, (_, index) => ({
            applicationId: parent.id, roundNumber: index + 1, title: "Page fixture", interviewType: "HR",
            scheduledAt: index < 8 ? new Date("2026-12-01T10:00:00Z") : null,
            timeZone: index < 8 ? "UTC" : null,
        })) });
        const pages = [];
        let after;
        do {
            const response = await get({ view: "all", applicationId: parent.id, interviewType: "HR", limit: "5", ...(after ? { after } : {}) });
            assert.equal(response.status, 200);
            pages.push(response.body);
            after = response.body.nextCursor;
        } while (after);
        assert.deepEqual(pages.map(({ interviews }) => interviews.length), [5, 5, 3]);
        const rows = pages.flatMap(({ interviews }) => interviews);
        assert.equal(new Set(rows.map(({ id }) => id)).size, 13);
        assert.ok(rows.slice(0, 8).every(({ scheduledAt }) => scheduledAt !== null));
        assert.ok(rows.slice(8).every(({ scheduledAt }) => scheduledAt === null));
    });
});
