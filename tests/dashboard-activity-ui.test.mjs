import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const key = Symbol.for("lifeos.activity-ui");
const boundary = {};
globalThis[key] = boundary;
const ref = 'globalThis[Symbol.for("lifeos.activity-ui")]';
const react = JSON.stringify(import.meta.resolve("react"));
registerHooks({
    resolve(specifier, context, nextResolve) {
        const source = {
            "./dashboard-history": `export function useDashboardSnapshot(){return ${ref}.snapshot;}`,
            "next/link": `import React from ${react}; export default (props)=>React.createElement('a',props);`,
            "@/components/ui": ["card", "button", "load-error", "skeleton", "content-skeletons"].map((name) =>
                `export * from ${JSON.stringify(new URL(`components/ui/${name}.tsx`, root).href)};`).join("\n"),
            "./recent-activity": `export const readRecentActivity=(...args)=>${ref}.readActivity(...args);`,
            "../../finance/server/finance-summary": `export const readFinanceSummary=async()=>({income:'0.00'});`,
            "../../health/server/health-summary": `export const readHealthSummary=async()=>({hasTodayLog:false});`,
            "../../career/server/overview-service": `export const readCareerOverview=async()=>({activeApplicationCount:0,trend:[],recentApplications:[]});`,
            "../../goals-habits/server/overview-service": `export const readGoalsHabitsOverview=async()=>({activeGoals:[],todayHabits:{pendingCount:0,completedCount:0,habits:[]},todayProgress:{eligible:0}});`,
        }[specifier];
        if (source) return { url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true };
        const file = specifier.startsWith("@/") ? new URL(specifier.slice(2), root) :
            specifier.startsWith(".") && context.parentURL?.startsWith(root.href) ? new URL(specifier, context.parentURL) : null;
        if (file) for (const extension of [".ts", ".tsx"]) {
            if (existsSync(new URL(file.href + extension))) return nextResolve(file.href + extension, context);
        }
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url.startsWith(root.href) && url.endsWith(".tsx")) return { format: "module", shortCircuit: true,
            source: ts.transpileModule(readFileSync(new URL(url), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext } }).outputText };
        return nextLoad(url, context);
    },
});
const { RecentActivity } = await import("../src/features/dashboard/components/recent-activity.tsx");
const { readDashboardSummary } = await import("../src/features/dashboard/server/dashboard-summary.ts");
const render = () => renderToStaticMarkup(React.createElement(RecentActivity));
const sample = (module, i = 0) => ({ id: module, module, activityType: { finance: "expense_recorded", health: "health_log_recorded", career: "application_created", goals: "goal_created", habits: "habit_completed" }[module],
    title: `Recorded ${module}`, description: `Fixture ${module}`, eventDate: `2026-11-01T20:00:0${i}.000Z`,
    href: { finance: "/finance/expenses", health: "/health", career: "/career/applications/application", goals: "/goals-habits/goals/goal", habits: "/goals-habits/habits/habit" }[module] });

beforeEach(() => {
    boundary.retries = 0;
    boundary.snapshot = { summary: { retry: () => { boundary.retries++; }, refreshing: false,
        data: { timeZone: "Asia/Kolkata", recentActivity: { ok: true, data: [] } } } };
    boundary.readActivity = async () => [];
});

test("mixed feed renders five module icons, direct destinations, viewer time and a separate logged calendar date", () => {
    boundary.snapshot.summary.data.recentActivity.data = ["finance", "health", "career", "goals", "habits"].map(sample);
    Object.assign(boundary.snapshot.summary.data.recentActivity.data[1], { calendarDate: "2026-10-31", description: "Steps: 0" });
    const html = render();
    assert.equal((html.match(/<li>/g) ?? []).length, 5);
    for (const label of ["Finance", "Health", "Career", "Goals", "Habits"]) assert.match(html, new RegExp(`class="sr-only">${label}<`));
    for (const row of boundary.snapshot.summary.data.recentActivity.data) assert.ok(html.includes(`href="${row.href}"`));
    assert.match(html, /Recent Activity.*Your latest activity across LifeOS/);
    assert.match(html, /dateTime="2026-10-31">31 Oct 2026.*2 Nov 2026/);
    assert.match(html, /Steps: 0/);
    assert.doesNotMatch(html, /View Health|View All|truncate/);
    assert.match(html, /wrap-anywhere/);
});

test("loading, empty, section failure and request failure are distinct, with a working retry", () => {
    assert.match(render(), /No activity recorded yet/);
    boundary.snapshot.summary.data = undefined;
    assert.match(render(), /Loading recent activity/);
    assert.doesNotMatch(render(), /No activity recorded yet/);
    boundary.snapshot.summary.data = { timeZone: "UTC", recentActivity: { ok: false, message: "Activity unavailable" } };
    assert.match(render(), /Unable to load recent activity/);
    boundary.snapshot.summary.error = "PRIVATE_DATABASE_URL";
    assert.doesNotMatch(render(), /PRIVATE_DATABASE_URL/);
    const element = RecentActivity().props.children[1];
    element.props.onRetry();
    assert.equal(boundary.retries, 1);
});

test("unsafe or unavailable activity destinations use safe implemented module pages", () => {
    const row = sample("career");
    row.href = "javascript:alert(1)";
    boundary.snapshot.summary.data.recentActivity.data = [row];
    assert.match(render(), /href="\/career"/);
    assert.doesNotMatch(render(), /javascript:/);
    delete row.href;
    assert.match(render(), /href="\/career"/);
});

test("dashboard independently handles activity failure and preserves other sections with one request timestamp", async (t) => {
    const client = {};
    const now = new Date("2026-11-01T20:00:00.000Z");
    const log = t.mock.method(console, "error", () => {});
    boundary.readActivity = async (...args) => {
        assert.deepEqual(args, [client, "fixture-owner", "Asia/Kolkata", now]);
        throw Error("PRIVATE_DATABASE_URL");
    };
    const result = await readDashboardSummary(client, "fixture-owner", "Asia/Kolkata", now);
    assert.deepEqual(result.recentActivity, { ok: false, error: "SECTION_UNAVAILABLE", message: "Unable to load Recent Activity." });
    assert.ok([result.finance, result.health, result.career, result.goalsHabits].every(({ ok }) => ok));
    assert.equal(result.today, "2026-11-02");
    assert.equal(result.asOf, now.toISOString());
    assert.deepEqual(log.mock.calls[0].arguments, ["[GET /api/dashboard] Recent Activity", { errorClass: "Error" }]);
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_DATABASE_URL/);
});
