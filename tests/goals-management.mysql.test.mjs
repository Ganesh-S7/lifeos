import "./helpers/register-typescript.mjs";
import "dotenv/config";
import { sameOriginHeaders, testOrigin } from "./helpers/mutation-request.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { registerHooks } from "node:module";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

test("Goal API on local MySQL", {
    skip: process.env.LIFEOS_TEST_MYSQL_GOALS_HABITS !== "1", timeout: 60000,
}, async (t) => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    assert.notEqual(process.env.NODE_ENV, "production");
    assert.ok(url.protocol === "mysql:" && url.hostname === "localhost" && (url.port || "3306") === "3306" &&
        url.pathname === "/lifeos" && !url.search && !url.hash);
    for (const { address } of await lookup("localhost", { all: true })) assert.ok(["127.0.0.1", "::1"].includes(address));

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { databaseAdapterOptions } = await import("../src/lib/server/database-config.ts");
    const db = new PrismaClient({ adapter: new PrismaMariaDb(databaseAdapterOptions()) });
    const users = [];
    const boundary = { db, session: null };
    const key = Symbol.for("lifeos.goals.mysql");
    const ref = 'globalThis[Symbol.for("lifeos.goals.mysql")]';
    globalThis[key] = boundary;
    const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
        const mock = specifier === "@/lib/auth" ? `export const auth={api:{getSession:()=>${ref}.session}};`
            : specifier === "@/lib/prisma" ? `export const prisma=${ref}.db;` : null;
        if (mock) return { url: "data:text/javascript," + encodeURIComponent(mock), shortCircuit: true };
        if (specifier.startsWith("@/")) return nextResolve(new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url).href, context);
        return nextResolve(specifier, context);
    } });
    t.after(async () => {
        hooks.deregister();
        delete globalThis[key];
        try {
            for (const user of users) {
                await db.user.deleteMany({ where: user });
                assert.equal(await db.goal.count({ where: { userId: user.id } }), 0);
                assert.equal(await db.habit.count({ where: { userId: user.id } }), 0);
            }
        } finally { await db.$disconnect(); }
    });
    for (const name of ["Goal fixture owner", "Other goal fixture owner"]) {
        const id = "goals-management-" + randomUUID();
        const email = id + "@example.invalid";
        await db.user.create({ data: { id, email, name } });
        users.push({ id, email });
    }
    const [owner, foreign] = users.map(({ id }) => id);
    const session = (id) => { boundary.session = id ? { user: { id } } : null; };
    const root = "../src/app/api/goals-habits/goals";
    const collection = await import(root + "/route.ts");
    const item = await import(root + "/[id]/route.ts");
    const status = await import(root + "/[id]/status/route.ts");
    const milestones = await import(root + "/[id]/milestones/route.ts");
    const milestone = await import(root + "/[id]/milestones/[milestoneId]/route.ts");
    const order = await import(root + "/[id]/milestones/order/route.ts");
    const base = testOrigin + "/api/goals-habits/goals";
    const request = (route, method, params, body, headers = sameOriginHeaders(), query = "") =>
        route[method](new Request(base + query, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
            params ? { params: Promise.resolve(params) } : undefined);
    const check = async (response, expected = 200) => {
        const result = await response;
        const body = await result.json();
        assert.equal(result.status, expected, JSON.stringify(body));
        assert.equal(result.headers.get("Cache-Control"), "private, no-store");
        return body;
    };
    const create = async (input) => (await check(request(collection, "POST", undefined, input), 201)).goal;
    const read = async (id) => (await check(request(item, "GET", { id }))).goal;
    const patch = async (goal, data) => (await check(request(item, "PATCH", { id: goal.id }, { expectedVersion: goal.version, ...data }))).goal;
    let outcome, measurable, checklist;

    await t.test("authentication, origin, strict contracts and indistinguishable ownership errors", async () => {
        await check(request(collection, "GET"), 401);
        session(owner);
        const input = { title: "Outcome fixture", trackingType: "OUTCOME" };
        await check(request(collection, "POST", undefined, input, sameOriginHeaders({ Origin: "https://foreign.invalid" })), 403);
        await check(request(collection, "POST", undefined, { ...input, userId: foreign }), 400);
        await check(request(collection, "GET", undefined, undefined, sameOriginHeaders(), "?userId=" + foreign), 400);
        outcome = await create(input);
        assert.equal(outcome.status, "NOT_STARTED");
        assert.equal("userId" in outcome, false);
        session(foreign);
        const absent = await check(request(item, "GET", { id: "missing" }), 404);
        assert.deepEqual(await check(request(item, "GET", { id: outcome.id }), 404), absent);
        assert.deepEqual(await check(request(item, "PATCH", { id: outcome.id }, { title: "Foreign write", expectedVersion: 0 }), 404), absent);
        assert.deepEqual(await check(request(item, "DELETE", { id: outcome.id }, { confirmDelete: true, expectedVersion: 0 }), 404), absent);
        session(owner);
    });
    await t.test("each tracking type creates, reads and edits with precise values and immutable type", async () => {
        outcome = await patch(outcome, { description: "A concrete result", targetDate: "2028-02-29" });
        assert.deepEqual(await read(outcome.id), outcome);
        assert.equal(outcome.targetDate, "2028-02-29");
        assert.equal(outcome.currentValue, null);
        measurable = await create({ title: "Measurement", trackingType: "MEASURABLE", targetValue: "5.25", unit: "km" });
        assert.equal(measurable.currentValue, "0.00");
        for (const currentValue of ["1.001", "-1", 1]) {
            await check(request(item, "PATCH", { id: measurable.id }, { currentValue, expectedVersion: measurable.version }), 400);
        }
        await check(request(item, "PATCH", { id: measurable.id }, { trackingType: "OUTCOME", expectedVersion: measurable.version }), 400);
        assert.equal((await read(measurable.id)).version, measurable.version);
        measurable = await patch(measurable, { currentValue: "9999999999999999.99" });
        assert.equal((await read(measurable.id)).currentValue, "9999999999999999.99");
        assert.equal(measurable.status, "NOT_STARTED");
        checklist = await create({ title: "Checklist", trackingType: "MILESTONE", milestones: ["First", "Second"] });
        assert.deepEqual(checklist.milestones.map(({ title }) => title), ["First", "Second"]);
        checklist = await patch(checklist, { title: "Renamed checklist" });
        assert.deepEqual(await read(checklist.id), checklist);
    });
    await t.test("filters, stable pages, target-date nulls last and capped progress", async () => {
        const get = async (query) => check(request(collection, "GET", undefined, undefined, sameOriginHeaders(), query));
        const first = await get("?sort=target-asc&limit=1");
        assert.equal(first.goals[0].id, outcome.id);
        assert.equal(first.hasMore, true);
        const second = await get("?sort=target-asc&limit=1&offset=1");
        assert.notEqual(second.goals[0].id, outcome.id);
        assert.equal(second.goals[0].targetDate, null);
        const all = await get("?view=ALL&sort=title-asc");
        assert.deepEqual(all.goals.map(({ title }) => title), ["Measurement", "Outcome fixture", "Renamed checklist"]);
        assert.equal(all.goals.find(({ id }) => id === measurable.id).progress.visualPercent, 100);
        assert.equal((await get("?view=HISTORY")).goals.length, 0);
        assert.equal((await get("?sort=created-desc")).goals[0].id, checklist.id);
    });
    await t.test("all five statuses, intentional completion and reopening preserve goal data", async () => {
        const original = measurable;
        for (const next of ["IN_PROGRESS", "PAUSED", "NOT_STARTED", "COMPLETED", "IN_PROGRESS", "CANCELLED", "IN_PROGRESS"]) {
            measurable = (await check(request(status, "PUT", { id: measurable.id }, { status: next, expectedVersion: measurable.version }))).goal;
            assert.equal(measurable.status, next);
            assert.equal(measurable.currentValue, original.currentValue);
            assert.equal(measurable.createdAt, original.createdAt);
            if (next === "COMPLETED" || next === "CANCELLED") {
                const history = await check(request(collection, "GET", undefined, undefined, sameOriginHeaders(), "?view=HISTORY"));
                assert.ok(history.goals.some(({ id }) => id === measurable.id));
                await check(request(status, "PUT", { id: measurable.id }, { status: "PAUSED", expectedVersion: measurable.version }), 400);
            }
        }
    });
    await t.test("milestone insertion, completion, editing, ordering and rollback", async () => {
        const params = { id: checklist.id };
        const edit = (mid, body) => request(milestone, "PATCH", { ...params, milestoneId: mid }, { expectedVersion: checklist.version, ...body });
        const old = checklist;
        await check(edit("missing", { title: "Missing" }), 404);
        assert.deepEqual(await read(checklist.id), old);
        await check(request(order, "PUT", params, { milestoneIds: [checklist.milestones[0].id, "foreign"], expectedVersion: checklist.version }), 400);
        assert.deepEqual(await read(checklist.id), old);
        checklist = (await check(request(milestones, "POST", params, { title: "Inserted", position: 1, expectedVersion: checklist.version }), 201)).goal;
        assert.deepEqual(checklist.milestones.map(({ title }) => title), ["First", "Inserted", "Second"]);
        const inserted = checklist.milestones[1].id;
        checklist = (await check(edit(inserted, { title: "Edited", isCompleted: true }))).goal;
        const reversed = checklist.milestones.map(({ id }) => id).reverse();
        checklist = (await check(request(order, "PUT", params, { milestoneIds: reversed, expectedVersion: checklist.version }))).goal;
        assert.deepEqual(checklist.milestones.map(({ id }) => id), reversed);
        checklist = (await check(edit(inserted, { isCompleted: false }))).goal;
        checklist = (await check(request(milestone, "DELETE", { ...params, milestoneId: inserted }, { confirmDelete: true, expectedVersion: checklist.version }))).goal;
        assert.deepEqual(checklist.milestones.map(({ position }) => position), [0, 1]);
        assert.equal(checklist.status, "NOT_STARTED");
    });
    await t.test("competing metadata and milestone writes have exactly one winner", async () => {
        const params = { id: checklist.id };
        const version = checklist.version;
        const responses = await Promise.all([
            request(item, "PATCH", params, { title: "Concurrent edit", expectedVersion: version }),
            request(milestone, "PATCH", { ...params, milestoneId: checklist.milestones[0].id }, { isCompleted: true, expectedVersion: version }),
        ]);
        assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409]);
        checklist = await read(checklist.id);
        assert.equal(checklist.version, version + 1);
        await check(request(item, "DELETE", params, { confirmDelete: true, expectedVersion: version }), 409);
    });
    await t.test("confirmed goal deletion detaches habits and preserves their periods and completions", async () => {
        const habit = await db.habit.create({ data: { userId: owner, goalId: checklist.id, name: "Linked synthetic habit",
            periods: { create: { effectiveFrom: new Date("2026-11-07"), lifecycleState: "ACTIVE", frequencyType: "DAILY" } },
            completions: { create: { completedOn: new Date("2026-11-07") } } }, include: { periods: true, completions: true } });
        const params = { id: checklist.id };
        await check(request(item, "DELETE", params, { confirmDelete: false, expectedVersion: checklist.version }), 400);
        await check(request(item, "DELETE", params, { confirmDelete: true, expectedVersion: checklist.version }));
        await check(request(item, "GET", params), 404);
        assert.equal(await db.goalMilestone.count({ where: { goalId: checklist.id } }), 0);
        assert.deepEqual(await db.habit.findUniqueOrThrow({ where: { id: habit.id }, include: { periods: true, completions: true } }),
            { ...habit, goalId: null });
    });
});
