import "./helpers/register-typescript.mjs";
import { sameOriginHeaders } from "./helpers/mutation-request.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { Decimal } from "@prisma/client/runtime/client";
const {
    careerApplicationCreateSchema,
    careerApplicationListSchema,
    careerApplicationStatusSchema,
    careerApplicationUpdateSchema,
    careerInterviewRequestSchema,
    careerInterviewStatusSchema,
    careerInterviewTypeSchema,
    careerStatusChangeSchema,
} = await import("../src/features/career/schemas/career-request-schema.ts");
const {
    changeCareerApplicationStatus,
    createCareerApplication,
    listCareerApplications,
    readCareerApplication,
    setCareerApplicationArchived,
} = await import("../src/features/career/server/application-service.ts");

const application = { company: "Example", role: "Engineer" };
const round = { roundNumber: 1, title: "Round one", interviewType: "TECHNICAL" };

test("Career contracts use the agreed enums and reject server-managed fields", () => {
    assert.deepEqual(careerApplicationStatusSchema.options, [
        "INTERESTED", "APPLIED", "SCREENING", "INTERVIEW", "OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN", "NO_RESPONSE",
    ]);
    assert.deepEqual(careerInterviewStatusSchema.options, ["PLANNED", "SCHEDULED", "COMPLETED", "CANCELLED"]);
    assert.deepEqual(careerInterviewTypeSchema.options, ["TECHNICAL", "HR", "MANAGERIAL", "SCREENING", "ASSIGNMENT", "OTHER"]);
    assert.equal(careerApplicationCreateSchema.parse(application).status, "INTERESTED");
    assert.equal(careerInterviewRequestSchema.parse(round).status, "PLANNED");
    for (const field of ["userId", "id", "statusVersion", "archivedAt", "unknown"]) {
        assert.equal(careerApplicationCreateSchema.safeParse({ ...application, [field]: "injected" }).success, false, field);
    }
    assert.equal(careerInterviewRequestSchema.safeParse({ ...round, applicationId: "foreign" }).success, false);
    assert.equal(careerApplicationCreateSchema.safeParse({ ...application, status: "applied" }).success, false);
});

test("Career dates distinguish calendar days from scheduled instants and preserve IANA zones", () => {
    for (const date of ["2026-02-29", "0999-01-01", "2026-01-01T00:00:00Z"]) {
        assert.equal(careerApplicationCreateSchema.safeParse({ ...application, appliedOn: date }).success, false, date);
        assert.equal(careerApplicationCreateSchema.safeParse({ ...application, nextFollowUpOn: date }).success, false, date);
    }
    assert.equal(careerApplicationCreateSchema.parse({ ...application, appliedOn: "2028-02-29" }).appliedOn, "2028-02-29");
    const scheduled = { ...round, status: "SCHEDULED", scheduledAt: "2026-11-06T10:00:00+05:30", timeZone: "Asia/Kolkata" };
    assert.equal(careerInterviewRequestSchema.parse(scheduled).timeZone, "Asia/Kolkata");
    for (const patch of [
        { timeZone: "Mars/Olympus" }, { timeZone: "+05:30" }, { timeZone: null },
        { scheduledAt: null }, { scheduledAt: "2026-11-06T10:00:00" },
    ]) {
        assert.equal(careerInterviewRequestSchema.safeParse({ ...scheduled, ...patch }).success, false);
    }
});

test("NO_RESPONSE creates initial history, filters exactly and requires confirmed versioned reopening", async () => {
    const db = database();
    const input = careerApplicationCreateSchema.parse({ ...application, status: "NO_RESPONSE" });
    const saved = await createCareerApplication(db, "owner", input);
    assert.deepEqual(saved.statusHistory.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [[null, "NO_RESPONSE"]]);
    const query = careerApplicationListSchema.parse({ status: "NO_RESPONSE" });
    assert.deepEqual((await listCareerApplications(db, "owner", query)).applications.map(({ id }) => id), [saved.id]);
    assert.deepEqual((await listCareerApplications(db, "other", query)).applications, []);
    const change = (status, expectedStatusVersion, confirmReopen = false) => changeCareerApplicationStatus(db, "owner", saved.id,
        careerStatusChangeSchema.parse({ status, expectedStatusVersion, confirmReopen }));
    assert.equal((await change("NO_RESPONSE", 0)).statusVersion, 0);
    await assert.rejects(change("APPLIED", 0), { code: "REOPEN_CONFIRMATION_REQUIRED" });
    assert.equal((await change("APPLIED", 0, true)).statusVersion, 1);
    assert.equal((await change("NO_RESPONSE", 1)).statusVersion, 2);
    await assert.rejects(change("APPLIED", 1, true), { code: "CONCURRENT_MODIFICATION" });
    const actual = await readCareerApplication(db, "owner", saved.id);
    assert.equal(actual.status, "NO_RESPONSE");
    assert.deepEqual(actual.statusHistory.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [
        [null, "NO_RESPONSE"], ["NO_RESPONSE", "APPLIED"], ["APPLIED", "NO_RESPONSE"],
    ]);
    assert.equal(careerApplicationStatusSchema.safeParse("no_response").success, false);
});

test("salary validation preserves the full DECIMAL(18,2) range and compares cents exactly", () => {
    const max = "9999999999999999.99";
    const salary = { ...application, expectedSalaryMin: "9999999999999999.98", expectedSalaryMax: max, salaryCurrency: "inr" };
    assert.equal(careerApplicationCreateSchema.parse(salary).salaryCurrency, "INR");
    assert.equal(careerApplicationCreateSchema.safeParse({ ...salary, expectedSalaryMax: "9999999999999999.97" }).success, false);
    for (const value of [10, "abc", "1e2", "-1", "1.001", "10000000000000000"]) {
        assert.equal(careerApplicationCreateSchema.safeParse({ ...salary, expectedSalaryMin: value }).success, false);
    }
    assert.equal(careerApplicationCreateSchema.safeParse({ ...salary, salaryCurrency: null }).success, false);
});

test("metadata replacement validates nullable fields, timestamps, and allowed list controls", () => {
    const edit = { ...application, expectedUpdatedAt: "2026-11-05T10:00:00.000Z" };
    assert.equal(careerApplicationUpdateSchema.parse({ ...edit, recruiterEmail: null, appliedOn: null }).recruiterEmail, null);
    for (const patch of [
        { expectedUpdatedAt: "2026-11-05" }, { recruiterEmail: "not-email" }, { jobUrl: "javascript:alert(1)" },
        { status: "APPLIED" }, { statusVersion: 2 }, { userId: "foreign" }, { archivedAt: null },
    ]) {
        assert.equal(careerApplicationUpdateSchema.safeParse({ ...edit, ...patch }).success, false);
    }
    const query = careerApplicationListSchema.parse({ q: " Engineer ", sort: "company-asc", limit: "20", offset: "40", archived: "true" });
    assert.equal(query.q, "Engineer");
    assert.equal(query.limit, 20);
    assert.equal(query.offset, 40);
    assert.equal(query.archived, true);
    for (const invalid of [{ sort: "unknown" }, { offset: "-1" }, { limit: "101" }, { archived: "all" }]) {
        assert.equal(careerApplicationListSchema.safeParse(invalid).success, false);
    }
});

function database({ failHistory = false, statusWriteCount } = {}) {
    const rows = [];
    const createdAt = new Date("2026-11-05T10:00:00Z");
    const find = ({ id, userId }) => rows.find((row) => row.id === id && row.userId === userId);
    const addHistory = (row, entry) => row.statusHistory.push({
        ...entry, id: String(row.statusHistory.length + 1), applicationId: row.id, changedAt: createdAt,
    });
    const careerApplication = {
        async create({ data: { statusHistory, ...data }, include }) {
            assert.ok(include.statusHistory);
            const row = {
                ...data,
                id: String(rows.length + 1),
                statusVersion: 0,
                archivedAt: null,
                createdAt,
                updatedAt: createdAt,
                interviews: [],
                statusHistory: [],
                expectedSalaryMin: data.expectedSalaryMin == null ? null : new Decimal(data.expectedSalaryMin),
            };
            addHistory(row, statusHistory.create);
            rows.push(row);
            return row;
        },
        async findUnique({ where }) {
            const row = find(where);
            return row ? { ...row } : null;
        },
        async findUniqueOrThrow({ where }) {
            const row = find(where);
            assert.ok(row);
            return row;
        },
        async findMany({ where, skip, take }) {
            return rows.filter((row) => row.userId === where.userId &&
                (where.archivedAt === null ? row.archivedAt === null : row.archivedAt !== null) &&
                (where.status === undefined || row.status === where.status)).slice(skip, skip + take);
        },
        async updateMany({ where, data }) {
            const row = find(where);
            if (where.statusVersion !== undefined) {
                assert.equal(where.archivedAt, null);
                if (statusWriteCount !== undefined) return { count: statusWriteCount };
                if (!row || row.archivedAt || row.statusVersion !== where.statusVersion) return { count: 0 };
                row.status = data.status;
                row.statusVersion += data.statusVersion.increment;
                return { count: 1 };
            }
            if (where.updatedAt) {
                if (!row || row.updatedAt.getTime() !== where.updatedAt.getTime()) return { count: 0 };
                Object.assign(row, data);
                return { count: 1 };
            }
            if (!row || (where.archivedAt === null) !== (row.archivedAt === null)) return { count: 0 };
            row.archivedAt = data.archivedAt;
            return { count: 1 };
        },
    };
    const careerApplicationStatusHistory = {
        async create({ data }) {
            if (failHistory) throw new Error("Synthetic history failure");
            const row = rows.find(({ id }) => id === data.applicationId);
            assert.ok(row);
            addHistory(row, data);
        },
    };
    return {
        careerApplication,
        async $transaction(callback, options) {
            assert.equal(options.isolationLevel, "Serializable");
            const snapshots = rows.map((row) => ({ ...row, statusHistory: [...row.statusHistory] }));
            try {
                return await callback({ careerApplication, careerApplicationStatusHistory });
            } catch (error) {
                rows.splice(0, rows.length, ...snapshots);
                throw error;
            }
        },
    };
}

test("creation nests initial status history in the same write and reads are owner-scoped", async () => {
    const db = database();
    const saved = await createCareerApplication(db, "owner", careerApplicationCreateSchema.parse({
        ...application, status: "APPLIED", appliedOn: "2026-11-05",
        expectedSalaryMin: "9999999999999999.99", salaryCurrency: "INR",
    }));
    assert.equal(saved.appliedOn, "2026-11-05");
    assert.equal(saved.expectedSalaryMin, "9999999999999999.99");
    assert.equal(saved.statusVersion, 0);
    assert.equal("userId" in saved, false);
    assert.deepEqual(saved.statusHistory.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [[null, "APPLIED"]]);
    await assert.rejects(readCareerApplication(db, "other", saved.id), { status: 404 });
    assert.deepEqual(await listCareerApplications(db, "other", careerApplicationListSchema.parse({})), {
        applications: [], hasMore: false,
    });
});

test("archive and restore preserve detail and history and default lists hide archived applications", async () => {
    const db = database();
    const { id } = await createCareerApplication(db, "owner", careerApplicationCreateSchema.parse(application));
    await assert.rejects(setCareerApplicationArchived(db, "other", id, true), { status: 404 });
    await setCareerApplicationArchived(db, "owner", id, true);
    const archived = await readCareerApplication(db, "owner", id);
    assert.ok(archived.archivedAt);
    assert.equal(archived.statusHistory.length, 1);
    await setCareerApplicationArchived(db, "owner", id, true);
    assert.equal((await readCareerApplication(db, "owner", id)).archivedAt, archived.archivedAt);
    assert.equal((await listCareerApplications(db, "owner", careerApplicationListSchema.parse({}))).applications.length, 0);
    assert.equal((await listCareerApplications(db, "owner", careerApplicationListSchema.parse({ archived: "true" }))).applications.length, 1);
    await assert.rejects(changeCareerApplicationStatus(db, "owner", id, {
        status: "APPLIED", expectedStatusVersion: 0, confirmReopen: false,
    }), { code: "APPLICATION_ARCHIVED" });
    await setCareerApplicationArchived(db, "owner", id, false);
    assert.equal((await readCareerApplication(db, "owner", id)).archivedAt, null);
});

test("status versions reject stale requests, current status is a no-op, and reopening requires confirmation", async () => {
    for (const version of [undefined, -1, 0.1, "0", 2_147_483_648]) {
        assert.equal(careerStatusChangeSchema.safeParse({ status: "APPLIED", expectedStatusVersion: version }).success, false);
    }
    const db = database();
    const { id } = await createCareerApplication(db, "owner", careerApplicationCreateSchema.parse({ ...application, status: "ACCEPTED" }));
    const change = (status, expectedStatusVersion, confirmReopen = false, userId = "owner") =>
        changeCareerApplicationStatus(db, userId, id, careerStatusChangeSchema.parse({ status, expectedStatusVersion, confirmReopen }));
    await assert.rejects(change("APPLIED", 0, true, "other"), { status: 404 });
    await assert.rejects(change("APPLIED", 0), { code: "REOPEN_CONFIRMATION_REQUIRED" });
    assert.equal((await change("ACCEPTED", 0)).statusVersion, 0);
    assert.equal((await change("APPLIED", 0, true)).statusVersion, 1);
    await assert.rejects(change("APPLIED", 0, true), { code: "CONCURRENT_MODIFICATION" });
    const detail = await readCareerApplication(db, "owner", id);
    assert.deepEqual(detail.statusHistory.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [
        [null, "ACCEPTED"], ["ACCEPTED", "APPLIED"],
    ]);
});

test("application routes enforce session ownership, trusted mutations, and private responses", async (t) => {
    const key = Symbol.for("lifeos.career-route-test");
    const boundary = { client: database(), session: null };
    globalThis[key] = boundary;
    const ref = 'globalThis[Symbol.for("lifeos.career-route-test")]';
    const hooks = registerHooks({
        resolve(specifier, context, nextResolve) {
            const mock = specifier === "@/lib/auth"
                ? `export const auth = { api: { getSession: () => ${ref}.session } };`
                : specifier === "@/lib/prisma" ? `export const prisma = ${ref}.client;` : null;
            if (mock) return { url: `data:text/javascript,${encodeURIComponent(mock)}`, shortCircuit: true };
            if (specifier.startsWith("@/")) {
                return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
            }
            return nextResolve(specifier, context);
        },
    });
    t.after(() => {
        hooks.deregister();
        delete globalThis[key];
    });

    const collection = await import("../src/app/api/career/applications/route.ts");
    const detail = await import("../src/app/api/career/applications/[id]/route.ts");
    const archive = await import("../src/app/api/career/applications/[id]/archive/route.ts");
    const statusRoute = await import("../src/app/api/career/applications/[id]/status/route.ts");
    const url = "http://localhost/api/career/applications";
    const post = (body, headers = sameOriginHeaders()) =>
        collection.POST(new Request(url, { method: "POST", headers, body: JSON.stringify(body) }));
    assert.equal((await collection.GET(new Request(url))).status, 401);
    boundary.session = { user: { id: "owner" } };
    assert.equal((await post(application, { Origin: "https://foreign.example" })).status, 403);
    assert.equal((await post({ ...application, userId: "foreign" })).status, 400);
    assert.equal((await collection.GET(new Request(`${url}?userId=foreign`))).status, 400);
    const saved = await post(application);
    assert.equal(saved.status, 201);
    assert.equal(saved.headers.get("Cache-Control"), "private, no-store");
    const { application: { id, updatedAt } } = await saved.json();
    const context = { params: Promise.resolve({ id }) };
    const getDetail = () => detail.GET(new Request(`${url}/${id}`), context);
    const put = (route, body, headers = sameOriginHeaders()) =>
        route.PUT(new Request(`${url}/${id}`, { method: "PUT", headers, body: JSON.stringify(body) }), context);
    const update = { ...application, role: "Staff Engineer", expectedUpdatedAt: updatedAt };
    assert.equal((await getDetail()).status, 200);
    assert.equal((await put(detail, update, { Origin: "https://foreign.example" })).status, 403);
    assert.equal((await put(detail, { ...update, status: "APPLIED" })).status, 400);
    assert.equal((await put(archive, { archived: true, userId: "foreign" })).status, 400);
    const changed = await put(detail, update);
    assert.equal(changed.status, 200);
    const { application: edited } = await changed.json();
    assert.equal(edited.role, "Staff Engineer");
    assert.equal(edited.statusHistory.length, 1);
    assert.equal((await put(detail, update)).status, 409);
    assert.equal((await put(archive, { archived: true })).status, 200);
    assert.equal((await (await collection.GET(new Request(url))).json()).applications.length, 0);
    assert.equal((await (await collection.GET(new Request(`${url}?archived=true`))).json()).applications.length, 1);
    assert.equal((await put(archive, { archived: false })).status, 200);

    const transition = (status, version, confirmReopen = false) =>
        put(statusRoute, { status, expectedStatusVersion: version, confirmReopen });
    const assertTransition = async (status, version, confirmReopen = false) => {
        const response = await transition(status, version, confirmReopen);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("Cache-Control"), "private, no-store");
        const { application } = await response.json();
        assert.equal(application.status, status);
        return application;
    };
    assert.equal((await assertTransition("APPLIED", 0)).statusVersion, 1);
    assert.equal((await assertTransition("APPLIED", 1)).statusVersion, 1);
    assert.equal((await (await getDetail()).json()).application.statusHistory.length, 2);
    assert.equal((await assertTransition("INTERESTED", 1)).statusVersion, 2);
    assert.equal((await transition("OFFER", 1)).status, 409);
    for (const patch of [
        { status: "applied", expectedStatusVersion: 2 }, { status: "OFFER" },
        { status: "OFFER", expectedStatusVersion: 2, userId: "foreign" },
    ]) assert.equal((await put(statusRoute, patch)).status, 400);
    assert.equal((await put(statusRoute, { status: "OFFER", expectedStatusVersion: 2 },
        { Origin: "https://foreign.example" })).status, 403);
    assert.equal((await put(archive, { archived: true })).status, 200);
    const archivedResponse = await transition("OFFER", 2);
    assert.equal(archivedResponse.status, 409);
    assert.equal((await archivedResponse.json()).error, "APPLICATION_ARCHIVED");
    await put(archive, { archived: false });
    let version = 2;
    for (const closed of ["ACCEPTED", "REJECTED", "WITHDRAWN", "NO_RESPONSE"]) {
        await assertTransition(closed, version++);
        const response = await transition("APPLIED", version);
        assert.equal(response.status, 409);
        assert.equal((await response.json()).error, "REOPEN_CONFIRMATION_REQUIRED");
        await assertTransition("APPLIED", version++, true);
    }
    const history = (await (await getDetail()).json()).application.statusHistory;
    assert.deepEqual(history.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [
        [null, "INTERESTED"], ["INTERESTED", "APPLIED"], ["APPLIED", "INTERESTED"],
        ["INTERESTED", "ACCEPTED"], ["ACCEPTED", "APPLIED"],
        ["APPLIED", "REJECTED"], ["REJECTED", "APPLIED"],
        ["APPLIED", "WITHDRAWN"], ["WITHDRAWN", "APPLIED"],
        ["APPLIED", "NO_RESPONSE"], ["NO_RESPONSE", "APPLIED"],
    ]);
    const missing = await statusRoute.PUT(new Request(`${url}/missing/status`, {
        method: "PUT", headers: sameOriginHeaders(),
        body: JSON.stringify({ status: "OFFER", expectedStatusVersion: 0 }),
    }), { params: Promise.resolve({ id: "missing" }) });
    assert.equal(missing.status, 404);
    boundary.session = { user: { id: "foreign" } };
    assert.equal((await getDetail()).status, 404);
    assert.equal((await put(detail, { ...update, expectedUpdatedAt: edited.updatedAt })).status, 404);
    assert.equal((await put(archive, { archived: true })).status, 404);
    assert.equal((await transition("OFFER", version)).status, 404);
    assert.deepEqual(await (await collection.GET(new Request(url))).json(), { applications: [], hasMore: false });
    boundary.session = null;
    assert.equal((await transition("OFFER", version)).status, 401);

    boundary.session = { user: { id: "owner" } };
    const failureDb = database({ failHistory: true });
    const failureRecord = await createCareerApplication(failureDb, "owner", careerApplicationCreateSchema.parse(application));
    boundary.client.$transaction = failureDb.$transaction;
    t.mock.method(console, "error", () => {});
    const failed = await transition("APPLIED", 0);
    assert.equal(failed.status, 500);
    assert.equal((await failed.json()).error, "INTERNAL_SERVER_ERROR");
    assert.deepEqual(await readCareerApplication(failureDb, "owner", failureRecord.id), failureRecord);
});

test("status guard requires exactly one affected row before inserting history", async () => {
    for (const statusWriteCount of [0, 2]) {
        const db = database({ statusWriteCount });
        const before = await createCareerApplication(db, "owner", careerApplicationCreateSchema.parse(application));
        await assert.rejects(changeCareerApplicationStatus(db, "owner", before.id, {
            status: "APPLIED", expectedStatusVersion: 0, confirmReopen: false,
        }), { code: "CONCURRENT_MODIFICATION" });
        assert.deepEqual(await readCareerApplication(db, "owner", before.id), before);
    }
});
