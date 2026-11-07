import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const key = Symbol.for("lifeos.goals-ui-tests");
const ref = 'globalThis[Symbol.for("lifeos.goals-ui-tests")]';
const state = globalThis[key] = { query: "", resource: {} };
const stubs = {
    "next/link": `import { createElement } from "${import.meta.resolve("react")}";
        export default function Link({ scroll, ...props }) { return createElement("a", props); }`,
    "next/navigation": `export const useRouter = () => ({ push() {}, replace() {} });
        export const useSearchParams = () => new URLSearchParams(${ref}.query);`,
    "../hooks/use-goals": `export const useGoalResource = () => ${ref}.resource;
        export const useGoalMutation = () => ({ pending: false, error: "", busy: () => false });`,
    "../hooks/use-resource": `export const useGoalsHabitsResource = (_, path) => path.includes("/week?") ? ${ref}.week ?? {} : ${ref}.resource;
        export const useGoalsHabitsMutation = () => ({ pending: false, error: "", busy: () => false });`,
};

registerHooks({
    resolve(specifier, context, nextResolve) {
        const mock = stubs[specifier];
        if (mock) return { url: "data:text/javascript," + encodeURIComponent(mock), shortCircuit: true };
        const file = specifier.startsWith("@/") ? new URL(specifier.slice(2), root)
            : specifier.startsWith(".") && context.parentURL?.startsWith(root.href) ? new URL(specifier, context.parentURL) : null;
        if (file) {
            for (const suffix of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
                if (existsSync(new URL(file.href + suffix))) return nextResolve(file.href + suffix, context);
            }
        }
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url.startsWith(root.href) && url.endsWith(".tsx")) {
            const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
                compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText;
            return { format: "module", source, shortCircuit: true };
        }
        return nextLoad(url, context);
    },
});

const { GoalsPage } = await import("../src/features/goals-habits/components/goals-page.tsx");
const { GoalDetailPage } = await import("../src/features/goals-habits/components/goal-detail-page.tsx");
const { GoalsHabitsOverviewPage } = await import("../src/features/goals-habits/components/overview-page.tsx");
const markup = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const goal = {
    id: "goal-1", title: "Launch the project", trackingType: "OUTCOME", status: "IN_PROGRESS",
    category: "CAREER", description: null, targetDate: null, createdAt: "2026-11-07T00:00:00Z",
    updatedAt: "2026-11-07T00:00:00Z", version: 0, milestones: [],
};
const detail = (overrides = {}) => {
    state.resource = { owner: "owner", data: { goal: { ...goal, ...overrides } } };
    return markup(GoalDetailPage, { id: goal.id });
};

test("Goals shows loading, request errors, and the selected empty view", () => {
    assert.match(markup(GoalsPage), /Loading goals/);
    state.resource = { error: "Request failed" };
    assert.match(markup(GoalsPage), /Request failed/);
    state.resource = { data: { goals: [], hasMore: false } };
    state.query = "view=HISTORY";
    assert.match(markup(GoalsPage), /No completed or cancelled goals/);
    state.query = "view=INVALID";
    assert.match(markup(GoalsPage), /goal filters in this URL are invalid/);
});

test("Goals retains URL filters and sorting across page links", () => {
    state.query = "view=ALL&sort=title-asc&status=IN_PROGRESS&offset=20";
    state.resource = { owner: "owner", data: {
        goals: [{ ...goal, progress: { visualPercent: null, percentage: null } }], hasMore: true,
    } };
    const html = markup(GoalsPage);
    assert.match(html, /Create goal/);
    assert.match(html, /href="\/goals-habits\/goals\/goal-1"/);
    assert.match(html, /sort=title-asc&amp;status=IN_PROGRESS&amp;offset=0/);
    assert.match(html, /sort=title-asc&amp;status=IN_PROGRESS&amp;offset=40/);
});

test("Outcome and empty milestone goals omit percentage progress", () => {
    const outcome = detail();
    assert.match(outcome, /aria-label="Goal actions"/);
    assert.match(outcome, /About this goal/);
    assert.doesNotMatch(outcome, /<progress/);
    const milestone = detail({ trackingType: "MILESTONE", status: "COMPLETED" });
    assert.match(milestone, /Completed/);
    assert.match(milestone, /Add a milestone to start tracking progress/);
    assert.doesNotMatch(milestone, /<progress/);
});

test("Measurable progress keeps the calculated percentage and caps the visual meter", () => {
    const html = detail({ trackingType: "MEASURABLE", currentValue: "12.5", targetValue: "10", unit: "km" });
    assert.match(html, /12\.5 km/);
    assert.match(html, /125\.00% complete/);
    assert.match(html, /Above target/);
    assert.match(html, /Edit progress/);
    assert.match(html, /<progress [^>]*aria-label="Goal progress"[^>]*value="100" max="100"/);
});

test("goal cards present purpose and exact values with tracking-specific progress", () => {
    state.query = "";
    state.resource = { owner: "owner", data: { hasMore: false, goals: [
        { ...goal, description: "A meaningful launch", targetDate: "2028-02-29", progress: { percentage: null, visualPercent: null } },
        { ...goal, id: "goal-2", title: "Training", trackingType: "MEASURABLE", currentValue: "9007199254740993.01",
            targetValue: "9007199254740993.03", unit: "km", progress: { percentage: "99.99", visualPercent: 99.99 } },
        { ...goal, id: "goal-3", title: "Plan a trip", trackingType: "MILESTONE", progress: { percentage: null, visualPercent: null } },
    ] } };
    const html = markup(GoalsPage);
    assert.match(html, /aria-label="Goals"[^>]*lg:grid-cols-2/);
    assert.match(html, /A meaningful launch/);
    assert.match(html, /datetime="2028-02-29"/i);
    assert.match(html, /9007199254740993\.01 km/);
    assert.match(html, /0\.02 km remaining/);
    assert.match(html, /Add a milestone to start tracking progress/);
    assert.equal((html.match(/<progress /g) ?? []).length, 1);
    assert.equal((html.match(/View details/g) ?? []).length, 3);
});

test("Milestone progress and accessible checklist actions reflect existing rows", () => {
    const html = detail({ trackingType: "MILESTONE", milestones: [
        { id: "m1", title: "Outline", isCompleted: true },
        { id: "m2", title: "Review", isCompleted: false },
    ] });
    assert.match(html, /1 of 2 milestones completed/);
    assert.match(html, /50\.00% complete/);
    assert.match(html, /aria-label="Move Outline down"/);
    assert.match(html, /aria-label="Edit Review"/);
    assert.match(html, /aria-label="Delete Review"/);
});

test("exact Goal status filter is visible and clears without losing the view or sort", () => {
    state.query = "view=ALL&status=COMPLETED&sort=title-asc&offset=20";
    state.resource = { data: { goals: [], hasMore: false } };
    const html = markup(GoalsPage);
    assert.match(html, /No goals with status Completed in this view/);
    assert.match(html, /href="\/goals-habits\/goals\?view=ALL&amp;sort=title-asc"[^>]*>Clear status filter/);
});

test("overview shows loading and errors without misleading totals", () => {
    state.query = "";
    state.resource = {};
    const loading = markup(GoalsHabitsOverviewPage);
    assert.match(loading, /Loading Goals &amp; Habits overview/);
    assert.doesNotMatch(loading, /Open Goals/);
    state.resource = { error: "Overview unavailable" };
    assert.match(markup(GoalsHabitsOverviewPage), /Overview unavailable/);
});

const emptyOverview = {
    days: 7, openGoalCount: 0, completedGoalCount: 0, activeHabitCount: 0, goalCount: 0, habitCount: 0,
    todayProgress: { completed: 0, eligible: 0 },
    todayHabits: { today: "2026-11-07", pendingCount: 0, scheduledCount: 0, habits: [] },
    statusCounts: { NOT_STARTED: 0, IN_PROGRESS: 0, PAUSED: 0, COMPLETED: 0, CANCELLED: 0 },
    activity: Array.from({ length: 7 }, (_, index) => ({ date: "2026-11-0" + (index + 1), count: 0 })),
    activeGoals: [],
};

test("empty Overview shows all five status links and a meaningful Today denominator", () => {
    state.query = "days=7";
    state.week = { data: { today: "2026-11-07", nextOffset: null, habits: [], dates: [
        "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08",
    ] } };
    state.resource = { owner: "owner", data: emptyOverview };
    const html = markup(GoalsHabitsOverviewPage);
    for (const status of ["NOT_STARTED", "IN_PROGRESS", "PAUSED", "COMPLETED", "CANCELLED"]) {
        assert.ok(html.includes('href="/goals-habits/goals?view=ALL&amp;status=' + status + '"'));
    }
    for (const text of ["No eligible habits today", "No habit completions in this range", "No goals yet", "No active habits to track this week", "Weekly Habit Tracker", "Add Goal", "Add Habit"]) {
        assert.ok(html.includes(text));
    }
    assert.match(html, /Daily completion counts for the last 7 days/);
    assert.match(html, /View all goals/);
});

test("Overview keeps its four metrics and renders compact progress only for trackable active goals", () => {
    state.query = "days=7";
    state.week = undefined;
    state.resource = { owner: "owner", data: { ...emptyOverview, openGoalCount: 3, activeHabitCount: 5,
        todayProgress: { completed: 1, eligible: 4 },
        activeGoals: [
            { ...goal, targetDate: "2026-12-14", progress: { percentage: null, visualPercent: null } },
            { ...goal, id: "measured", trackingType: "MEASURABLE", currentValue: "15.50", targetValue: "10.00", unit: "km",
                progress: { percentage: "155.00", visualPercent: 100 } },
            { ...goal, id: "milestone", trackingType: "MILESTONE", progress: { percentage: "50.00", visualPercent: 50 } },
        ],
    } };
    const html = markup(GoalsHabitsOverviewPage);
    for (const text of ["Open Goals", "Goals Completed", "Active Habits", "Today’s Progress", "1 / 4",
        "Check in here and see your progress for the week", "15.50 / 10.00 km", "155.00% complete", "50.00% complete"]) {
        assert.ok(html.includes(text), text);
    }
    assert.match(html, /<progress [^>]*value="100" max="100"/);
    assert.equal((html.match(/<progress /g) ?? []).length, 2);
    for (const path of ["/goals-habits/goals?view=ACTIVE", "/goals-habits/goals/goal-1", "/goals-habits/goals/measured", "/goals-habits/goals/milestone"]) {
        assert.ok(html.includes('href="' + path + '"'));
    }
});
