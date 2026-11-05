import "./helpers/register-typescript.mjs";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { sameOriginHeaders } from "./helpers/mutation-request.mjs";

test("follow-up APIs and concurrency on guarded local MySQL", {
    skip: process.env.LIFEOS_TEST_MYSQL_CAREER !== "1", timeout: 60_000,
}, async (t) => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    assert.ok(url.protocol === "mysql:" && url.hostname === "localhost" && (url.port || "3306") === "3306" &&
        url.pathname === "/lifeos" && !url.search && !url.hash && process.env.NODE_ENV !== "production");
    for (const { address } of await lookup("localhost", { all: true })) assert.ok(["127.0.0.1", "::1"].includes(address));
    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { databaseAdapterOptions } = await import("../src/lib/server/database-config.ts");
    const { createCareerApplication, setCareerApplicationArchived, updateCareerApplication } = await import("../src/features/career/server/application-service.ts");
    const { careerApplicationCreateSchema } = await import("../src/features/career/schemas/career-request-schema.ts");
    const { careerFollowUpListSchema } = await import("../src/features/career/schemas/follow-up-schema.ts");
    const { mutateCareerFollowUp, readCareerFollowUps } = await import("../src/features/career/server/follow-up-service.ts");
    const [writer, reader] = [0, 1].map(() => new PrismaClient({ adapter: new PrismaMariaDb(databaseAdapterOptions()) }));
    const owners = [];
    const key = Symbol.for("lifeos.follow-up-mysql");
    const boundary = globalThis[key] = { session: null, client: writer };
    const ref = 'globalThis[Symbol.for("lifeos.follow-up-mysql")]';
    const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
        const mock = specifier === "@/lib/auth" ? `export const auth={api:{getSession:()=>${ref}.session}};`
            : specifier === "@/lib/prisma" ? `export const prisma=${ref}.client;` : null;
        if (mock) return { url: `data:text/javascript,${encodeURIComponent(mock)}`, shortCircuit: true };
        if (specifier.startsWith("@/")) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
        return nextResolve(specifier, context);
    } });
    t.after(async () => {
        hooks.deregister(); delete globalThis[key];
        try {
            for (const { id, email } of owners) {
                await writer.user.deleteMany({ where: { id, email } });
                assert.equal(await writer.careerApplication.count({ where: { userId: id } }), 0);
            }
        } finally { await Promise.all([writer.$disconnect(), reader.$disconnect()]); }
    });
    for (const name of ["Follow-up fixture owner", "Other follow-up fixture owner"]) {
        const id = `follow-up-test-${randomUUID()}`, email = `${id}@example.invalid`;
        await writer.user.create({ data: { id, email, name } }); owners.push({ id, email });
    }
    const [owner, other] = owners.map(({ id }) => id);
    const createApp = (userId, date) => createCareerApplication(writer, userId,
        careerApplicationCreateSchema.parse({ company: "Follow-up fixture", role: "Engineer", nextFollowUpOn: date, followUpNote: "Fixture note" }));
    let app = await createApp(owner);
    const foreign = await createApp(other, "2026-11-06");
    const record = await import("../src/app/api/career/applications/[id]/follow-up/route.ts");
    const overview = await import("../src/app/api/career/follow-ups/route.ts");
    async function call(method, input, id = app.id, headers = sameOriginHeaders()) {
        const response = await record[method](new Request(`http://localhost/api/career/applications/${id}/follow-up`, {
            method, headers, body: JSON.stringify(input),
        }), { params: Promise.resolve({ id }) });
        return { status: response.status, body: await response.json() };
    }
    async function get(query = {}) {
        const response = await overview.GET(new Request(`http://localhost/api/career/follow-ups?${new URLSearchParams({ timeZone: "Asia/Kolkata", ...query })}`));
        assert.equal(response.headers.get("Cache-Control"), "private, no-store");
        return { status: response.status, body: await response.json() };
    }
    const schedule = (row, patch = {}) => ({ expectedUpdatedAt: row.updatedAt, nextFollowUpOn: "2026-11-06", followUpNote: "Reply to recruiter", ...patch });

    await t.test("authentication, origin and rejected ownership fields", async () => {
        assert.equal((await get()).status, 401);
        for (const method of ["PUT", "DELETE"]) assert.equal((await call(method, schedule(app))).status, 401);
        boundary.session = { user: { id: owner } };
        for (const method of ["PUT", "DELETE"]) assert.equal((await call(method, schedule(app), app.id, { Origin: "https://foreign.example" })).status, 403);
        assert.equal((await call("PUT", schedule(app, { userId: other }))).status, 400);
        assert.equal((await call("DELETE", { expectedUpdatedAt: app.updatedAt, userId: other })).status, 400);
        assert.equal((await get({ userId: other })).status, 400);
    });
    await t.test("schedule, reschedule, real dates, owner isolation and no status history changes", async () => {
        const saved = await call("PUT", schedule(app)); assert.equal(saved.status, 200); app = saved.body.application;
        assert.equal(app.nextFollowUpOn, "2026-11-06"); assert.equal(app.followUpNote, "Reply to recruiter");
        const moved = await call("PUT", schedule(app, { nextFollowUpOn: "2028-02-29", followUpNote: null }));
        assert.equal(moved.status, 200); app = moved.body.application; assert.equal(app.nextFollowUpOn, "2028-02-29");
        assert.equal(app.followUpNote, null);
        const before = await reader.careerApplication.findUnique({ where: { id: app.id }, include: { statusHistory: true } });
        for (const date of ["2026-02-29", "2026-04-31", "2026-11-06T00:00:00Z"]) assert.equal((await call("PUT", schedule(app, { nextFollowUpOn: date }))).status, 400);
        assert.deepEqual(await reader.careerApplication.findUnique({ where: { id: app.id }, include: { statusHistory: true } }), before);
        assert.equal(before.status, "INTERESTED"); assert.equal(before.statusHistory.length, 1);
        for (const id of [foreign.id, "missing"]) {
            assert.equal((await call("PUT", schedule(app), id)).status, 404);
            assert.equal((await call("DELETE", { expectedUpdatedAt: app.updatedAt }, id)).status, 404);
        }
        assert.ok((await get()).body.followUps.every(({ id }) => id !== foreign.id));
    });
    await t.test("completion and clear remove both fields from the queue without claiming history", async () => {
        const completed = await call("DELETE", { expectedUpdatedAt: app.updatedAt });
        assert.equal(completed.status, 200); app = completed.body.application;
        assert.equal(app.nextFollowUpOn, null); assert.equal(app.followUpNote, null);
        assert.ok(!(await get()).body.followUps.some(({ id }) => id === app.id));
        app = (await call("PUT", schedule(app))).body.application;
        const cleared = await call("DELETE", { expectedUpdatedAt: app.updatedAt });
        assert.equal(cleared.status, 200); app = cleared.body.application;
        assert.equal(app.nextFollowUpOn, null); assert.equal(app.followUpNote, null);
    });
    await t.test("calendar buckets at Kolkata midnight and archived exclusion", async () => {
        const dates = ["2026-11-05", "2026-11-06", "2026-11-07"];
        const fixtures = [];
        for (const date of dates) fixtures.push(await createApp(owner, date));
        const archived = await createApp(owner, "2026-11-06");
        await setCareerApplicationArchived(writer, owner, archived.id, true);
        for (const [view, expected] of [["OVERDUE", 0], ["TODAY", 1], ["UPCOMING", 2]]) {
            const result = await readCareerFollowUps(reader, owner, careerFollowUpListSchema.parse({ view, timeZone: "Asia/Kolkata" }), new Date("2026-11-05T18:30:00Z"));
            assert.deepEqual(result.followUps.map(({ id }) => id), [fixtures[expected].id]);
            assert.equal(result.today, "2026-11-06");
        }
        assert.equal((await call("PUT", schedule(archived), archived.id)).status, 409);
        assert.equal((await call("DELETE", { expectedUpdatedAt: archived.updatedAt }, archived.id)).status, 409);
        await setCareerApplicationArchived(writer, owner, archived.id, false);
        assert.ok((await get()).body.followUps.some(({ id }) => id === archived.id));
    });
    await t.test("stable bounded cursor pagination includes tied dates exactly once", async () => {
        for (let i = 0; i < 23; i++) await createApp(owner, i < 15 ? "2026-11-06" : "2026-11-07");
        const rows = []; let after;
        do {
            const response = await get({ limit: "5", ...(after ? { after } : {}) });
            assert.equal(response.status, 200); assert.ok(response.body.followUps.length <= 5);
            rows.push(...response.body.followUps); after = response.body.nextCursor;
        } while (after);
        assert.equal(rows.length, 27); assert.equal(new Set(rows.map(({ id }) => id)).size, 27);
        assert.deepEqual(rows.map(({ nextFollowUpOn, id }) => `${nextFollowUpOn}/${id}`), rows.map(({ nextFollowUpOn, id }) => `${nextFollowUpOn}/${id}`).sort());
        assert.equal((await get({ after: "bad" })).status, 400);
    });
    await t.test("concurrent schedule and completion have one winner, stale writes preserve the winner", async () => {
        app = (await call("PUT", schedule(app))).body.application;
        const outcomes = await Promise.allSettled([
            mutateCareerFollowUp(writer, owner, app.id, schedule(app, { followUpNote: "Winning reschedule" })),
            mutateCareerFollowUp(reader, owner, app.id, { expectedUpdatedAt: app.updatedAt }),
        ]);
        assert.equal(outcomes.filter(({ status }) => status === "fulfilled").length, 1);
        assert.equal(outcomes.find(({ status }) => status === "rejected").reason.status, 409);
        const winner = outcomes.find(({ status }) => status === "fulfilled").value.application;
        assert.equal((await call("PUT", schedule(app))).status, 409);
        assert.equal((await call("DELETE", { expectedUpdatedAt: app.updatedAt })).status, 409);
        const stored = await reader.careerApplication.findUnique({ where: { id: app.id } });
        assert.equal(stored.followUpNote, winner.followUpNote);
        assert.equal(stored.updatedAt.toISOString(), winner.updatedAt);
        app = winner;
    });
    await t.test("full metadata edits cannot silently overwrite a follow-up written after the form opened", async () => {
        const old = app;
        app = (await call("PUT", schedule(app))).body.application;
        await assert.rejects(updateCareerApplication(writer, owner, app.id, {
            company: old.company, role: old.role, expectedUpdatedAt: old.updatedAt, nextFollowUpOn: null, followUpNote: null,
        }), (error) => error.status === 409);
        assert.equal((await reader.careerApplication.findUnique({ where: { id: app.id } })).followUpNote, app.followUpNote);
    });
    await t.test("competing archive and follow-up writes preserve pending data and exclude archived rows", async () => {
        const row = await createApp(owner, "2026-11-06");
        const results = await Promise.allSettled([
            mutateCareerFollowUp(writer, owner, row.id, schedule(row, { followUpNote: "Concurrent archive note" })),
            setCareerApplicationArchived(reader, owner, row.id, true),
        ]);
        assert.equal(results[1].status, "fulfilled");
        if (results[0].status === "rejected") assert.equal(results[0].reason.status, 409);
        const stored = await writer.careerApplication.findUnique({ where: { id: row.id } });
        assert.ok(stored.archivedAt); assert.ok(stored.nextFollowUpOn);
        assert.ok(!(await get()).body.followUps.some(({ id }) => id === row.id));
        await setCareerApplicationArchived(writer, owner, row.id, false);
        const restored = await writer.careerApplication.findUnique({ where: { id: row.id } });
        assert.equal(restored.followUpNote, stored.followUpNote);
    });
});
