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
        export default function Link(props) { return createElement("a", props); }`,
    "next/navigation": `export const useRouter = () => ({ push() {}, replace() {} });
        export const useSearchParams = () => new URLSearchParams(${ref}.query);`,
    "../hooks/use-goals": `export const useGoalResource = () => ${ref}.resource;
        export const useGoalMutation = () => ({ pending: false, error: "", busy: () => false });`,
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
    assert.match(outcome, /Mark completed/);
    assert.doesNotMatch(outcome, /<progress/);
    const milestone = detail({ trackingType: "MILESTONE", status: "COMPLETED" });
    assert.match(milestone, /Reopen goal/);
    assert.match(milestone, /Add a milestone to start tracking progress/);
    assert.doesNotMatch(milestone, /<progress/);
});

test("Measurable progress keeps the calculated percentage and caps the visual meter", () => {
    const html = detail({ trackingType: "MEASURABLE", currentValue: "12.5", targetValue: "10", unit: "km" });
    assert.match(html, /12\.5 km/);
    assert.match(html, /125\.00% complete/);
    assert.match(html, /<progress [^>]*aria-label="Goal progress"[^>]*value="100" max="100"/);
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
