import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { equivalentElapsedCalendarPeriods, equivalentElapsedPeriods } from "../src/features/finance/utils/finance-comparisons.ts";

test("elapsed Finance periods clamp shorter months and preserve existing boundaries", () => {
    for (const [year, month, day, prior] of [[2026, 2, 31, "2026-02-28"], [2024, 2, 31, "2024-02-29"], [2026, 0, 8, "2025-12-08"]]) {
        const today = new Date(year, month, day);
        const { previousMonthEndCutoff, ...existing } = equivalentElapsedPeriods(today);
        const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        assert.deepEqual(equivalentElapsedCalendarPeriods(date), existing);
        assert.equal(existing.previousEnd, prior);
        assert.equal(previousMonthEndCutoff, new Date(year, month, 1).toISOString());
    }
});

test("dashboard authenticates once, validates one timezone, and captures time before session lookup", async (t) => {
    const instant = new Date("2026-11-30T18:29:59.999Z");
    t.mock.timers.enable({ apis: ["Date"], now: instant });
    const calls = [];
    let authCalls = 0;
    const boundary = {
        session: null,
        getSession: ({ headers }) => {
            assert.equal(headers.get("cookie"), "fixture-session=1");
            authCalls++;
            t.mock.timers.tick(1);
            return boundary.session;
        },
        read: (...args) => { calls.push(args); return { result: "fixture" }; },
    };
    const key = Symbol.for("lifeos.dashboard.route.test");
    const ref = 'globalThis[Symbol.for("lifeos.dashboard.route.test")]';
    globalThis[key] = boundary;
    const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
        const source = {
            "@/lib/auth": `export const auth={api:{getSession:${ref}.getSession}};`,
            "@/lib/prisma": "export const prisma={};",
            "@/features/dashboard/server/dashboard-summary": `export const readDashboardSummary=(...args)=>${ref}.read(...args);`,
        }[specifier];
        if (source) return { url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true };
        if (specifier.startsWith("@/")) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
        return nextResolve(specifier, context);
    } });
    t.after(() => { hooks.deregister(); delete globalThis[key]; });
    const { GET } = await import("../src/app/api/dashboard/route.ts");
    const call = async (query, status) => {
        const response = await GET(new Request(`http://localhost/api/dashboard?${query}`, { headers: { cookie: "fixture-session=1" } }));
        assert.equal(response.status, status);
        assert.equal(response.headers.get("Cache-Control"), "private, no-store");
        return response.json();
    };
    assert.equal((await call("timeZone=UTC", 401)).error, "UNAUTHORIZED");
    boundary.session = { user: { id: "fixture-owner" } };
    for (const query of ["", "timeZone=Invalid/Zone", "timeZone=UTC&userId=foreign", "timeZone=UTC&timeZone=Asia/Kolkata"]) {
        assert.equal((await call(query, 400)).error, "INVALID_INPUT");
    }
    assert.equal(calls.length, 0);
    t.mock.timers.setTime(instant.getTime());
    assert.deepEqual(await call("timeZone=Asia/Kolkata", 200), { result: "fixture" });
    assert.deepEqual(calls, [[{}, "fixture-owner", "Asia/Kolkata", instant]]);
    assert.equal(authCalls, 6);

    const log = t.mock.method(console, "error", () => {});
    boundary.read = () => { throw Error("fixture private details"); };
    assert.deepEqual(await call("timeZone=UTC", 500), { error: "INTERNAL_SERVER_ERROR", message: "Unable to load your dashboard." });
    assert.deepEqual(log.mock.calls[0].arguments, ["[GET /api/dashboard]", { errorClass: "Error" }]);
});
