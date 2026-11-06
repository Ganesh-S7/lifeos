import "./helpers/register-typescript.mjs";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

test("Career applications against local MySQL", {
    skip: process.env.LIFEOS_TEST_MYSQL_CAREER !== "1",
    timeout: 60_000,
}, async (t) => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    assert.notEqual(process.env.NODE_ENV, "production");
    assert.ok(url.protocol === "mysql:" && url.hostname === "localhost" &&
        (url.port || "3306") === "3306" && url.pathname === "/lifeos" && !url.search && !url.hash,
    "Career integration tests require localhost:3306/lifeos over TCP.");
    for (const { address } of await lookup("localhost", { all: true })) {
        assert.ok(["127.0.0.1", "::1"].includes(address));
    }

    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { databaseAdapterOptions } = await import("../src/lib/server/database-config.ts");
    const {
        createCareerApplication, readCareerApplication, listCareerApplications,
        setCareerApplicationArchived, changeCareerApplicationStatus, updateCareerApplication,
    } = await import("../src/features/career/server/application-service.ts");
    const {
        careerApplicationCreateSchema, careerApplicationListSchema,
        careerInterviewRequestSchema, careerStatusChangeSchema, careerApplicationUpdateSchema,
    } = await import("../src/features/career/schemas/career-request-schema.ts");
    const { readCareerPipelinePage } = await import("../src/features/career/server/pipeline-service.ts");
    const [writer, reader] = [0, 1].map(() => new PrismaClient({
        adapter: new PrismaMariaDb(databaseAdapterOptions()),
    }));
    const owners = [];
    t.after(async () => {
        try {
            for (const { id, email } of owners) {
                await writer.user.deleteMany({ where: { id, email } });
                assert.equal(await writer.careerApplication.count({ where: { userId: id } }), 0);
            }
        } finally {
            await Promise.all([writer.$disconnect(), reader.$disconnect()]);
        }
    });

    for (const name of ["Owner", "Other owner"]) {
        const id = `career-test-${randomUUID()}`;
        const email = `${id}@example.invalid`;
        await writer.user.create({ data: { id, name, email } });
        owners.push({ id, email });
    }
    const [owner, other] = owners.map(({ id }) => id);
    const input = careerApplicationCreateSchema.parse({
        company: "Synthetic Career fixture",
        role: "Engineer",
        appliedOn: "2028-02-29",
        nextFollowUpOn: "2028-03-01",
        followUpNote: "Check in",
        expectedSalaryMin: "9999999999999999.98",
        expectedSalaryMax: "9999999999999999.99",
        salaryCurrency: "INR",
    });
    const saved = await createCareerApplication(writer, owner, input);
    const read = () => readCareerApplication(reader, owner, saved.id);
    const status = (value, expectedStatusVersion, confirmReopen = false) =>
        careerStatusChangeSchema.parse({ status: value, expectedStatusVersion, confirmReopen });

    await t.test("application and initial history commit together with exact salary and calendar dates", async () => {
        const actual = await read();
        assert.deepEqual(actual, saved);
        assert.equal(actual.status, "INTERESTED");
        assert.equal(actual.statusVersion, 0);
        assert.equal(actual.appliedOn, input.appliedOn);
        assert.equal(actual.nextFollowUpOn, input.nextFollowUpOn);
        assert.equal(actual.expectedSalaryMin, input.expectedSalaryMin);
        assert.equal(actual.expectedSalaryMax, input.expectedSalaryMax);
        assert.equal(actual.salaryCurrency, "INR");
        assert.deepEqual(actual.statusHistory.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [[null, "INTERESTED"]]);
    });

    const round = careerInterviewRequestSchema.parse({
        roundNumber: 1,
        title: "Technical interview",
        interviewType: "TECHNICAL",
        status: "SCHEDULED",
        scheduledAt: "2028-03-01T00:15:30.123+05:30",
        timeZone: "Asia/Kolkata",
    });
    const interview = { ...round, scheduledAt: new Date(round.scheduledAt), applicationId: saved.id };
    await t.test("MySQL enforces foreign keys and unique round numbers and preserves interview instants", async () => {
        const missing = `missing-${randomUUID()}`;
        await assert.rejects(createCareerApplication(writer, missing, input), { code: "P2003" });
        await assert.rejects(writer.careerInterview.create({ data: { ...interview, applicationId: missing } }), { code: "P2003" });
        await assert.rejects(writer.careerApplicationStatusHistory.create({
            data: { applicationId: missing, toStatus: "APPLIED" },
        }), { code: "P2003" });
        await writer.careerInterview.create({ data: interview });
        await assert.rejects(writer.careerInterview.create({ data: interview }), { code: "P2002" });
        const second = await createCareerApplication(writer, other, input);
        await writer.careerInterview.create({ data: { ...interview, applicationId: second.id } });
        const [actual] = (await read()).interviews;
        assert.equal(actual.scheduledAt, "2028-02-29T18:45:30.123Z");
        assert.equal(actual.timeZone, "Asia/Kolkata");
    });

    await t.test("owner isolation and archive/restore preserve interviews and history", async () => {
        const before = await read();
        const list = (userId, archived) =>
            listCareerApplications(reader, userId, careerApplicationListSchema.parse({ archived }));
        await assert.rejects(readCareerApplication(reader, other, saved.id), { status: 404 });
        await assert.rejects(setCareerApplicationArchived(writer, other, saved.id, true), { status: 404 });
        await assert.rejects(changeCareerApplicationStatus(writer, other, saved.id, status("APPLIED", 0)), { status: 404 });
        assert.ok((await list(other)).applications.every(({ id }) => id !== saved.id));
        await setCareerApplicationArchived(writer, owner, saved.id, true);
        const archived = await read();
        assert.ok(archived.archivedAt);
        assert.equal((await list(owner)).applications.length, 0);
        assert.deepEqual((await list(owner, "true")).applications.map(({ id }) => id), [saved.id]);
        await assert.rejects(changeCareerApplicationStatus(writer, owner, saved.id, status("APPLIED", 0)), { code: "APPLICATION_ARCHIVED" });
        await setCareerApplicationArchived(writer, owner, saved.id, false);
        const restored = await read();
        assert.equal(restored.archivedAt, null);
        assert.equal(restored.statusVersion, before.statusVersion);
        assert.deepEqual(restored.interviews, before.interviews);
        assert.deepEqual(restored.statusHistory, before.statusHistory);
        assert.equal(restored.nextFollowUpOn, before.nextFollowUpOn);
    });

    await t.test("concurrent status changes have one winner and one history entry", async () => {
        const results = await Promise.allSettled([
            changeCareerApplicationStatus(writer, owner, saved.id, status("APPLIED", 0)),
            changeCareerApplicationStatus(reader, owner, saved.id, status("SCREENING", 0)),
        ]);
        const winners = results.filter(({ status }) => status === "fulfilled");
        const losers = results.filter(({ status }) => status === "rejected");
        assert.equal(winners.length, 1);
        assert.equal(losers.length, 1);
        assert.equal(losers[0].reason.code, "CONCURRENT_MODIFICATION");
        const winner = winners[0].value.status;
        await assert.rejects(changeCareerApplicationStatus(reader, owner, saved.id, status(winner, 0)), { code: "CONCURRENT_MODIFICATION" });
        assert.equal((await changeCareerApplicationStatus(writer, owner, saved.id, status(winner, 1))).statusVersion, 1);
        const actual = await read();
        assert.equal(actual.statusVersion, 1);
        assert.equal(actual.status, winner);
        assert.deepEqual(actual.statusHistory.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [
            [null, "INTERESTED"], ["INTERESTED", winner],
        ]);
    });

    await t.test("archive and restore serialize with status writes and preserve committed history", async () => {
        const application = await createCareerApplication(writer, owner, input);
        const detail = () => readCareerApplication(reader, owner, application.id);

        async function archiveBeforeStatus(archived, expectedVersion) {
            const locked = Promise.withResolvers();
            const release = Promise.withResolvers();
            const started = Promise.withResolvers();
            const archive = writer.$transaction(async (tx) => {
                await setCareerApplicationArchived(tx, owner, application.id, archived);
                locked.resolve();
                await release.promise;
            }, { isolationLevel: "Serializable" });
            // Propagate failures to the barrier instead of leaving a waiting test.
            archive.catch(locked.reject);
            await locked.promise;
            const statusClient = {
                $transaction: (callback, options) => reader.$transaction((tx) => {
                    started.resolve();
                    return callback(tx);
                }, options),
            };
            const change = changeCareerApplicationStatus(statusClient, owner, application.id,
                status("APPLIED", expectedVersion));
            const outcome = Promise.allSettled([archive, change]);
            await started.promise;
            release.resolve();
            const [archiveResult, statusResult] = await outcome;
            assert.equal(archiveResult.status, "fulfilled");
            return statusResult;
        }

        const archived = await archiveBeforeStatus(true, 0);
        assert.equal(archived.status, "rejected");
        assert.equal(archived.reason.code, "APPLICATION_ARCHIVED");
        assert.equal((await detail()).statusHistory.length, 1);
        assert.equal((await detail()).statusVersion, 0);

        const restored = await archiveBeforeStatus(false, 0);
        assert.equal(restored.status, "fulfilled");
        assert.equal(restored.value.statusVersion, 1);

        const changed = Promise.withResolvers();
        const release = Promise.withResolvers();
        const statusClient = {
            $transaction: (callback, options) => writer.$transaction(async (tx) => {
                const result = await callback(tx);
                changed.resolve();
                await release.promise;
                return result;
            }, options),
        };
        const change = changeCareerApplicationStatus(statusClient, owner, application.id, status("OFFER", 1));
        change.catch(changed.reject);
        await changed.promise;
        const archive = setCareerApplicationArchived(reader, owner, application.id, true);
        const outcome = Promise.allSettled([change, archive]);
        release.resolve();
        for (const result of await outcome) assert.equal(result.status, "fulfilled");
        const actual = await detail();
        assert.ok(actual.archivedAt);
        assert.equal(actual.status, "OFFER");
        assert.equal(actual.statusVersion, 2);
        assert.deepEqual(actual.statusHistory.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [
            [null, "INTERESTED"], ["INTERESTED", "APPLIED"], ["APPLIED", "OFFER"],
        ]);
    });

    await t.test("a real duplicate history key rolls back both creation and status changes", async () => {
        const before = await read();
        const duplicateHistoryId = before.statusHistory[0].id;
        // Only inject a conflicting fixture ID. Prisma still executes the nested writes on MySQL.
        function collide({ data, ...args }) {
            return {
                ...args,
                data: {
                    ...data,
                    statusHistory: { create: { ...data.statusHistory.create, id: duplicateHistoryId } },
                },
            };
        }
        const failingCreate = {
            careerApplication: { create: (args) => writer.careerApplication.create(collide(args)) },
        };
        const beforeCount = await reader.careerApplication.count({ where: { userId: owner } });
        await assert.rejects(createCareerApplication(failingCreate, owner, input), { code: "P2002" });
        assert.equal(await reader.careerApplication.count({ where: { userId: owner } }), beforeCount);

        const failingUpdate = {
            $transaction: (callback, options) => writer.$transaction((tx) => callback({
                careerApplication: {
                    findUnique: (args) => tx.careerApplication.findUnique(args),
                    updateMany: (args) => tx.careerApplication.updateMany(args),
                    findUniqueOrThrow: (args) => tx.careerApplication.findUniqueOrThrow(args),
                },
                careerApplicationStatusHistory: {
                    create: ({ data }) => tx.careerApplicationStatusHistory.create({
                        data: { ...data, id: duplicateHistoryId },
                    }),
                },
            }), options),
        };
        await assert.rejects(changeCareerApplicationStatus(failingUpdate, owner, saved.id,
            status("OFFER", before.statusVersion)), { code: "P2002" });
        assert.deepEqual(await read(), before);
    });

    await t.test("metadata edits preserve status and history, clear nullable fields, and reject stale or foreign edits", async () => {
        const before = await read();
        const input = careerApplicationUpdateSchema.parse({
            company: "Updated company",
            role: "Updated role",
            expectedUpdatedAt: before.updatedAt,
            expectedSalaryMin: "9999999999999999.98",
            salaryCurrency: "INR",
            appliedOn: null,
            nextFollowUpOn: null,
        });
        await assert.rejects(updateCareerApplication(writer, other, saved.id, input), { status: 404 });
        const competing = await Promise.allSettled([
            updateCareerApplication(writer, owner, saved.id, input),
            updateCareerApplication(reader, owner, saved.id, { ...input, role: "Competing role" }),
        ]);
        const winner = competing.find((result) => result.status === "fulfilled");
        const loser = competing.find((result) => result.status === "rejected");
        assert.ok(winner);
        assert.equal(loser?.reason.code, "CONCURRENT_MODIFICATION");
        const actual = await read();
        assert.deepEqual(actual, winner.value);
        assert.equal(actual.expectedSalaryMin, input.expectedSalaryMin);
        assert.equal(actual.expectedSalaryMax, null);
        assert.equal(actual.appliedOn, null);
        assert.equal(actual.nextFollowUpOn, null);
        assert.equal(actual.followUpNote, null);
        assert.equal(actual.status, before.status);
        assert.equal(actual.statusVersion, before.statusVersion);
        assert.deepEqual(actual.statusHistory, before.statusHistory);
        assert.deepEqual(actual.interviews, before.interviews);
    });

    await t.test("search, combined filters, deterministic sorting and pagination use owned MySQL rows", async () => {
        const data = { status: "APPLIED", location: "Bengaluru", workMode: "Remote", employmentType: "Full-time" };
        const create = (patch, userId = owner) => createCareerApplication(writer, userId, careerApplicationCreateSchema.parse({
            ...data, company: "Zebra%_ Labs", role: "Backend Engineer", ...patch,
        }));
        const earliest = await create({ appliedOn: "2028-01-01" });
        const latest = await create({ company: "Alpha", role: "Zebra%_ Engineer", appliedOn: "2028-02-01" });
        const undated = await create({ company: "Beta", role: "Zebra%_ Engineer" });
        await create({ company: "ZebraXX Labs" });
        await create({ location: "Mumbai" });
        await create({ status: "OFFER" });
        await create({ workMode: "On-site" });
        await create({ employmentType: "Contract" });
        await create({}, other);
        const archived = await create({});
        await setCareerApplicationArchived(writer, owner, archived.id, true);

        const filters = { q: "zebra%_", ...data };
        const list = (patch = {}) => listCareerApplications(reader, owner, careerApplicationListSchema.parse({
            ...filters, ...patch,
        }));
        const ids = (result) => result.applications.map(({ id }) => id);
        const first = await list({ sort: "applied-desc", limit: "2" });
        assert.deepEqual(ids(first), [latest.id, earliest.id]);
        assert.equal(first.hasMore, true);
        const second = await list({ sort: "applied-desc", limit: "2", offset: "2" });
        assert.deepEqual(ids(second), [undated.id]);
        assert.equal(second.hasMore, false);
        assert.deepEqual(ids(await list({ sort: "applied-asc" })), [earliest.id, latest.id, undated.id]);
        assert.deepEqual(ids(await list({ sort: "company-asc" })), [latest.id, undated.id, earliest.id]);
        assert.deepEqual(ids(await list({ archived: "true" })), [archived.id]);
    });

    await t.test("NO_RESPONSE persists in application and history enums with confirmed reopening, filters and overview counts", async () => {
        const id = `career-test-${randomUUID()}`;
        const email = `${id}@example.invalid`;
        await writer.user.create({ data: { id, name: "No response fixture", email } });
        owners.push({ id, email });
        const saved = await createCareerApplication(writer, id, careerApplicationCreateSchema.parse({
            company: "Synthetic no response fixture", role: "Engineer", status: "NO_RESPONSE",
        }));
        assert.equal(saved.statusVersion, 0);
        assert.deepEqual(saved.statusHistory.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [[null, "NO_RESPONSE"]]);
        const change = (value, version, confirm = false) => changeCareerApplicationStatus(writer, id, saved.id, status(value, version, confirm));
        assert.equal((await change("NO_RESPONSE", 0)).statusVersion, 0);
        await assert.rejects(change("APPLIED", 0), { code: "REOPEN_CONFIRMATION_REQUIRED" });
        assert.equal((await change("APPLIED", 0, true)).statusVersion, 1);
        assert.equal((await change("NO_RESPONSE", 1)).statusVersion, 2);
        await assert.rejects(change("APPLIED", 1, true), { code: "CONCURRENT_MODIFICATION" });
        const detail = await readCareerApplication(reader, id, saved.id);
        assert.deepEqual(detail.statusHistory.map(({ fromStatus, toStatus }) => [fromStatus, toStatus]), [
            [null, "NO_RESPONSE"], ["NO_RESPONSE", "APPLIED"], ["APPLIED", "NO_RESPONSE"],
        ]);
        const filter = careerApplicationListSchema.parse({ status: "NO_RESPONSE" });
        assert.deepEqual((await listCareerApplications(reader, id, filter)).applications.map(({ id }) => id), [saved.id]);
        assert.ok((await listCareerApplications(reader, other, filter)).applications.every((row) => row.id !== saved.id));
        const { readCareerOverview } = await import("../src/features/career/server/overview-service.ts");
        const overview = await readCareerOverview(reader, id, "Asia/Kolkata");
        assert.equal(overview.totalTrackedCount, 1);
        assert.equal(overview.statusCounts.NO_RESPONSE, 1);
        assert.equal(Object.keys(overview.statusCounts).length, 9);
        assert.equal(overview.activeApplicationCount, 0);
        await setCareerApplicationArchived(writer, id, saved.id, true);
        assert.equal((await readCareerOverview(reader, id, "Asia/Kolkata")).statusCounts.NO_RESPONSE, 0);
    });

    await t.test("pipeline cursor pages include all active owned applications beyond the list cap", async () => {
        const id = `career-test-${randomUUID()}`;
        const email = `${id}@example.invalid`;
        await writer.user.create({ data: { id, name: "Pipeline fixture", email } });
        owners.push({ id, email });
        const statuses = ["INTERESTED", "APPLIED", "SCREENING", "INTERVIEW", "OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN", "NO_RESPONSE"];
        await writer.careerApplication.createMany({ data: Array.from({ length: 205 }, (_, index) => ({
            userId: id, company: "Pipeline synthetic fixture", role: String(index), status: statuses[index % statuses.length],
        })) });
        await writer.careerApplication.create({ data: { userId: id, company: "Archived fixture", role: "Archived", archivedAt: new Date() } });
        const pages = [];
        let after;
        do {
            const page = await readCareerPipelinePage(reader, id, after);
            pages.push(page);
            after = page.nextCursor;
        } while (after);
        assert.deepEqual(pages.map(({ applications }) => applications.length), [100, 100, 5]);
        const applications = pages.flatMap(({ applications }) => applications);
        assert.equal(new Set(applications.map(({ id }) => id)).size, 205);
        assert.equal(new Set(applications.map(({ status }) => status)).size, 9);
        assert.ok(applications.every((row) => row.company === "Pipeline synthetic fixture" && row.archivedAt === null));
        assert.deepEqual(await readCareerPipelinePage(reader, `missing-${randomUUID()}`), { applications: [], nextCursor: null });
    });
});
