import { mysqlTestTarget } from "./helpers/mysql-test-target.mjs";
import "./helpers/register-typescript.mjs";
import { sameOriginHeaders } from "./helpers/mutation-request.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import test from "node:test";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

test("Health log API and dashboard readings persist correctly on disposable MySQL", {
    skip: process.env.LIFEOS_TEST_MYSQL_HEALTH !== "1", timeout: 60000,
}, async t => {
    const { PrismaClient } = await import("../src/generated/prisma/client.ts");
    const { databaseAdapterOptions } = await import("../src/lib/server/database-config.ts");
    const { calendarStorageDate: date, viewerCalendarDate, addCalendarDays } = await import("../src/features/goals-habits/utils/calendar.ts");
    const db = new PrismaClient({ adapter: new PrismaMariaDb({ ...databaseAdapterOptions(), allowPublicKeyRetrieval: true }) });
    const users = [];
    const boundary = { db, session: null };
    const key = Symbol.for("lifeos.health-logs.mysql");
    globalThis[key] = boundary;
    const ref = 'globalThis[Symbol.for("lifeos.health-logs.mysql")]';
    const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
        const source = specifier === "@/lib/auth" ? `export const auth={api:{getSession:()=>${ref}.session}};`
            : specifier === "@/lib/prisma" ? `export const prisma=${ref}.db;` : null;
        if (source) return { url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true };
        if (specifier === "next/server") return nextResolve("next/server.js", context);
        if (specifier.startsWith("@/")) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
        return nextResolve(specifier, context);
    } });
    try {
        const [target] = await db.$queryRaw`SELECT DATABASE() AS name`;
        assert.equal(target.name, mysqlTestTarget.database);
        for (const label of ["owner", "foreign", "readings", "fallback"]) {
            const id = `health-mysql-${label}-${randomUUID()}`;
            const user = { id, email: `${id}@example.invalid` };
            await db.user.create({ data: { ...user, name: "Synthetic Health fixture" } });
            users.push(user);
        }
        const [owner, foreign, readings, fallback] = users.map(user => user.id);
        boundary.session = { user: { id: owner } };
        const instant = new Date("2026-11-18T00:30:00Z");
        t.mock.timers.enable({ apis: ["Date"], now: instant });
        const { POST } = await import("../src/app/api/health/logs/route.ts");
        const { dashboardWidgetReaders } = await import("../src/features/dashboard/server/dashboard-widgets.ts");
        const { readHealthSummary } = await import("../src/features/health/server/health-summary.ts");
        const snapshot = async () => JSON.stringify(await db.healthLog.findMany({
            where: { userId: { in: users.map(user => user.id) } }, orderBy: { id: "asc" },
        }));
        const call = async (body, query = "timeZone=UTC", headers = sameOriginHeaders()) => {
            const response = await POST(new Request(`http://localhost/api/health/logs?${query}`, {
                method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
            }));
            assert.equal(response.headers.get("cache-control"), "private, no-store");
            return { status: response.status, body: await response.json() };
        };
        const accept = async (input, query) => {
            const response = await call(input, query);
            assert.equal(response.status, 200, JSON.stringify(response.body));
            const persisted = await db.healthLog.findUniqueOrThrow({ where: { id: response.body.log.id } });
            assert.equal(persisted.userId, owner);
            assert.equal(persisted.date.toISOString(), `${input.date}T00:00:00.000Z`);
            for (const field of ["steps", "weightKg", "sleepMinutes", "waterMl", "caloriesKcal", "proteinGrams", "carbsGrams", "fiberGrams"]) {
                assert.equal(persisted[field] == null ? null : Number(persisted[field]), input[field] ?? null);
            }
            assert.equal(await db.healthLog.count({ where: { userId: owner, date: date(input.date) } }), 1);
            return response.body.log;
        };
        const reject = async (input, status, code, query, headers) => {
            const before = await snapshot();
            const response = await call(input, query, headers);
            assert.equal(response.status, status);
            assert.equal(response.body.error, code);
            assert.equal(await snapshot(), before, "Rejected request changed persisted Health records");
            return response.body;
        };

        await t.test("viewer-local today and yesterday persist; tomorrow never creates or alters records", async () => {
            for (const [zone, today] of [["UTC", "2026-11-18"], ["Asia/Kolkata", "2026-11-18"], ["America/Los_Angeles", "2026-11-17"]]) {
                const query = new URLSearchParams({ timeZone: zone }).toString();
                await accept({ date: today, steps: 0 }, query);
                await accept({ date: addCalendarDays(today, -1), steps: 200 }, query);
                await reject({ date: addCalendarDays(today, 1), steps: 900 }, 400, "INVALID_INPUT", query);
            }
        });

        await t.test("local midnight, month/year and DST boundaries use calendar dates rather than UTC dates", async () => {
            for (const [before, day] of [["2026-11-30T18:29:59Z", "2026-12-01"], ["2026-12-31T18:29:59Z", "2027-01-01"]]) {
                t.mock.timers.setTime(new Date(before).getTime());
                await reject({ date: day, steps: 1 }, 400, "INVALID_INPUT", "timeZone=Asia/Kolkata");
                t.mock.timers.tick(1000);
                await accept({ date: day, steps: 1 }, "timeZone=Asia/Kolkata");
            }
            for (const value of ["2026-03-08T07:30:00Z", "2026-03-08T10:30:00Z", "2026-11-01T08:30:00Z", "2026-11-01T09:30:00Z"]) {
                const now = new Date(value);
                t.mock.timers.setTime(now.getTime());
                const today = viewerCalendarDate("America/Los_Angeles", now);
                await accept({ date: today, steps: 2 }, "timeZone=America/Los_Angeles");
                await reject({ date: addCalendarDays(today, 1), steps: 3 }, 400, "INVALID_INPUT", "timeZone=America/Los_Angeles");
            }
            t.mock.timers.setTime(instant.getTime());
        });

        await t.test("invalid dates and missing, invalid or duplicate timezone parameters leave MySQL unchanged", async () => {
            for (const day of ["2026-02-29", "2026-02-30", "2026-04-31", "2026-13-01", "2026-1-1", "2026-11-18T00:00:00Z"]) {
                await reject({ date: day, steps: 1 }, 400, "INVALID_INPUT");
            }
            for (const query of ["", "timeZone=", "timeZone=Invalid/Zone", "timeZone=UTC&timeZone=Asia/Kolkata"]) {
                await reject({ date: "2026-11-17", steps: 1 }, 400, "INVALID_INPUT", query);
            }
        });

        let owned;
        await t.test("an owned ID updates only that row and can move to an unoccupied date", async () => {
            owned = await accept({ date: "2026-10-15", steps: 120, weightKg: 70.25, proteinGrams: 90.01 });
            const others = await db.healthLog.findMany({ where: { userId: owner, id: { not: owned.id } }, orderBy: { id: "asc" } });
            const updated = await accept({ id: owned.id, date: "2026-10-14", steps: 130 });
            assert.equal(updated.id, owned.id);
            assert.deepEqual(await db.healthLog.findMany({ where: { userId: owner, id: { not: owned.id } }, orderBy: { id: "asc" } }), others);
            assert.equal(await db.healthLog.count({ where: { userId: owner, date: date("2026-10-15") } }), 0);
        });

        await t.test("foreign and unknown IDs return identical 404s with no date fallback, even for existing owned dates", async () => {
            const foreignRow = await db.healthLog.create({ data: { userId: foreign, date: date("2026-10-14"), steps: 777, weightKg: "80.12" } });
            let expected;
            for (const id of [randomUUID(), foreignRow.id]) {
                for (const day of ["2026-10-14", "2026-10-13"]) {
                    const response = await reject({ id, date: day, steps: 999 }, 404, "NOT_FOUND");
                    expected ??= response;
                    assert.deepEqual(response, expected);
                }
            }
            assert.deepEqual(await db.healthLog.findUniqueOrThrow({ where: { id: foreignRow.id } }), foreignRow);
        });

        await t.test("without ID, existing dates update in place and new owned dates create one row", async () => {
            const before = await db.healthLog.count({ where: { userId: owner } });
            assert.equal((await accept({ date: "2026-10-14", steps: 0 })).id, owned.id);
            assert.equal(await db.healthLog.count({ where: { userId: owner } }), before);
            const created = await accept({ date: "2026-10-13", steps: 50 });
            assert.notEqual(created.id, owned.id);
            assert.equal((await accept({ date: "2026-10-13", steps: 60 })).id, created.id);
            assert.equal(await db.healthLog.count({ where: { userId: owner } }), before + 1);
        });

        await t.test("moving an owned ID onto another owned date returns 409 without partial updates", async () => {
            await reject({ id: owned.id, date: "2026-10-13", steps: 500 }, 409, "DUPLICATE_DATE");
        });

        await t.test("unauthenticated and untrusted-origin requests cannot alter persisted rows", async () => {
            boundary.session = null;
            await reject({ date: "2026-10-14", steps: 999 }, 401, "UNAUTHORIZED");
            boundary.session = { user: { id: owner } };
            await reject({ date: "2026-10-14", steps: 999 }, 403, "UNTRUSTED_ORIGIN", "timeZone=UTC", { Origin: "https://untrusted.example.invalid" });
        });

        await t.test("latest weight/sleep, recent readings and the 90-day trend exclude future and foreign rows", async () => {
            for (const [day, weightKg, sleepMinutes] of [["2026-08-20", "61.00", 400], ["2026-08-21", "62.00", 410],
                ["2026-11-17", "69.00", 420], ["2026-11-18", "70.00", 430], ["2026-11-19", "99.00", 990]]) {
                await db.healthLog.create({ data: { userId: readings, date: date(day), weightKg, sleepMinutes } });
            }
            await db.healthLog.create({ data: { userId: foreign, date: date("2026-11-18"), weightKg: "150.00", sleepMinutes: 1000 } });
            for (const [zone, expectedToday, latestWeight, latestSleep] of [["Asia/Kolkata", "2026-11-18", 70, 430], ["America/Los_Angeles", "2026-11-17", 69, 420]]) {
                const today = viewerCalendarDate(zone, instant);
                assert.equal(today, expectedToday);
                const measurements = await dashboardWidgetReaders.measurements(db, readings, today);
                assert.ok(measurements.logs.every(row => row.date <= today));
                assert.equal(measurements.logs.filter(row => row.weightKg !== undefined).sort((a, b) => b.date.localeCompare(a.date))[0].weightKg, latestWeight);
                assert.equal(measurements.logs.filter(row => row.sleepMinutes !== undefined).sort((a, b) => b.date.localeCompare(a.date))[0].sleepMinutes, latestSleep);
                const trend = await dashboardWidgetReaders.weightTrend(db, readings, today);
                assert.ok(trend.some(row => row.date === today));
                assert.ok(trend.some(row => row.date === addCalendarDays(today, -89)));
                assert.ok(trend.every(row => row.date >= addCalendarDays(today, -89) && row.date <= today));
                assert.ok((await dashboardWidgetReaders.recentHealth(db, readings, today)).every(row => row.date <= today));
                const summary = await readHealthSummary(db, readings, today, addCalendarDays(today, -30));
                assert.equal(summary.todayMeasures.weightKg, latestWeight);
                assert.equal(summary.todayMeasures.sleepMinutes, latestSleep);
            }
            // A future-only dataset produces empty readings, rather than a fabricated latest value.
            await db.healthLog.create({ data: { userId: fallback, date: date("2026-11-19"), weightKg: "99.00", sleepMinutes: 990 } });
            assert.deepEqual((await dashboardWidgetReaders.measurements(db, fallback, "2026-11-18")).logs, []);
        });

        await t.test("summary fallbacks retain recorded zeroes and respect the inclusive lower date boundary", async () => {
            await db.healthLog.createMany({ data: [
                { userId: fallback, date: date("2026-10-18"), steps: 111, sleepMinutes: 222 },
                { userId: fallback, date: date("2026-10-19"), steps: 0, sleepMinutes: 0 },
            ] });
            const summary = await readHealthSummary(db, fallback, "2026-11-18", "2026-10-19");
            assert.equal(summary.hasTodayLog, false);
            assert.deepEqual(summary.highlights, [
                { key: "steps", value: 0, date: "2026-10-19" }, { key: "sleepMinutes", value: 0, date: "2026-10-19" },
            ]);
            assert.deepEqual((await readHealthSummary(db, fallback, "2026-11-18", "2026-10-20")).highlights, []);
        });
    } finally {
        t.mock.timers.reset();
        try {
            for (const user of users) {
                assert.equal((await db.user.deleteMany({ where: user })).count, 1);
                assert.equal(await db.healthLog.count({ where: { userId: user.id } }), 0);
            }
        } finally {
            hooks.deregister();
            delete globalThis[key];
            await db.$disconnect();
        }
    }
});
