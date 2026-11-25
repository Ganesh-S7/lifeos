import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const key = Symbol.for("lifeos.dashboard-previews");
const boundary = {};
globalThis[key] = boundary;
const ref = 'globalThis[Symbol.for("lifeos.dashboard-previews")]';
const react = JSON.stringify(import.meta.resolve("react"));
const ui = `import React from ${react};
    export const Card = (props) => React.createElement('section', props);
    export const Badge = ({children}) => React.createElement('span', null, children);
    export const Button = ({variant, ...props}) => React.createElement('button', props);
    export const LoadError = ({message}) => React.createElement('p', {role:'alert'}, message);
    export const Skeleton = () => null;
    export const SkeletonRegion = ({label}) => React.createElement('p', {role:'status'}, label);`;
const stubs = {
    "@/components/ui": ui, "@/components/ui/badge": ui,
    "@/lib/auth-client": "export const authClient={};",
    "./dashboard-history": `export function useDashboardSnapshot(){return ${ref}.state;}`,
    "@/features/goals-habits/hooks/use-resource": `export function useGoalsHabitsMutation(){return ${ref}.mutation;}`,
    "next/link": `import React from ${react}; export default (props)=>React.createElement('a',props);`,
};
registerHooks({
    resolve(specifier, context, nextResolve) {
        let stub = stubs[specifier];
        if (specifier === "react" && context.parentURL?.endsWith("/dashboard-previews.tsx")) {
            stub = `export * from ${react}; import {useState as real} from ${react};
                export const useState=(initial)=>${ref}.invoke ? [${ref}.selected,(id)=>{${ref}.selected=id;}] : real(initial);`;
        }
        if (stub) return { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true };
        const file = specifier.startsWith("@/") ? new URL(specifier.slice(2), root)
            : specifier.startsWith(".") && context.parentURL?.startsWith(root.href) ? new URL(specifier, context.parentURL) : null;
        if (file) for (const extension of [".ts", ".tsx"]) {
            if (existsSync(new URL(file.href + extension))) return nextResolve(file.href + extension, context);
        }
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url.startsWith(root.href) && url.endsWith(".tsx")) return {
            format: "module", shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
                compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText,
        };
        return nextLoad(url, context);
    },
});
const { TodayHabitsPreview, OpenGoalsPreview, CareerSnapshot } = await import("../src/features/dashboard/components/dashboard-previews.tsx");
const render = (Component) => renderToStaticMarkup(React.createElement(Component));
const today = "2026-11-09";
const habit = (id, completed = false) => ({ id, name: `Habit ${id}`, completed, pending: !completed,
    weekly: { actual: Number(completed), target: 2, targetAchieved: false } });
const ok = (data) => ({ ok: true, data });
const failed = (message) => ({ ok: false, message });

beforeEach(() => {
    boundary.invoke = false;
    boundary.selected = undefined;
    boundary.reloads = 0;
    boundary.state = { summary: { refreshing: false, retry: () => { boundary.reloads++; }, data: { today,
        goalsHabits: ok({ todayHabits: { completedCount: 2, pendingCount: 7, eligibleCount: 9,
            habits: [habit("A", true), habit("B"), habit("C"), habit("D"), habit("E"), habit("F", true)] }, openGoals: [] }),
        career: ok({ activeApplicationCount: 0, submittedPreviousSevenDays: 0, recentApplications: [] }),
    } } };
    boundary.mutation = { pending: false, run: (write, saved) => {
        boundary.write = write(new AbortController().signal).then(saved);
        return boundary.write;
    } };
});

test("today’s habits show three rows, pending first, with exact counts and detail links", () => {
    const html = render(TodayHabitsPreview);
    assert.match(html, /2 of 9 completed.*7 remaining · 22%.*Showing 3 of 9 habits/);
    assert.deepEqual([...html.matchAll(/aria-label="Habit ([A-Z]) completed today"/g)].map(([, id]) => id), ["B", "C", "A"]);
    assert.match(html, /href="\/goals-habits\/habits\/B".*0 of 2 this week/);
    assert.match(html, /href="\/goals-habits\/habits"[^>]*>View All Habits/);
});

test('only the habit card fills the two-column desktop row and anchors its preview count', () => {
    const html = render(TodayHabitsPreview);
    assert.match(html, /@min-\[800px\]:h-full/);
    assert.match(html, /@min-\[800px\]:flex-1/);
    assert.match(html, /@min-\[800px\]:mt-auto">Showing 3 of 9 habits/);
    assert.doesNotMatch(render(OpenGoalsPreview), /@min-\[800px\]:h-full/);
});

test("today’s habit rows always show schedule or weekly metadata beside a separate checkbox", () => {
    const habits = boundary.state.summary.data.goalsHabits.data.todayHabits.habits;
    habits[1].weekly = null;
    habits[0].weekly.targetAchieved = true;
    const html = render(TodayHabitsPreview);
    assert.match(html, /<button[^>]*aria-label="Habit B completed today"[^>]*>.*?<\/button><a[^>]*aria-label="Habit B"[^>]*>.*?Scheduled today.*?<\/a>/);
    assert.match(html, /1 of 2 this week · Target achieved/);
});

test('habit progress uses exact API counts, distinguishes completion and avoids a percentage for empty days', () => {
    const preview = boundary.state.summary.data.goalsHabits.data.todayHabits;
    Object.assign(preview, { completedCount: 5, pendingCount: 1, eligibleCount: 6 });
    let html = render(TodayHabitsPreview);
    assert.match(html, /5 of 6 completed.*1 remaining · 83%/);
    assert.match(html, /role="progressbar"[^>]*aria-valuenow="83"/);
    assert.match(html, /style="width:83%"/);
    assert.match(html, /aria-checked="true"/);
    Object.assign(preview, { completedCount: 6, pendingCount: 0 });
    assert.match(render(TodayHabitsPreview), /aria-valuenow="100"/);
    Object.assign(preview, { completedCount: 0, pendingCount: 0, eligibleCount: 0, habits: [] });
    html = render(TodayHabitsPreview);
    assert.match(html, /No habits scheduled for today/);
    assert.doesNotMatch(html, /role="progressbar"|0%|100%/);
});

test("inline check-in and undo use the existing endpoint and keep the changed habit in the preview", async (t) => {
    const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}));
    boundary.invoke = true;
    const checkbox = () => {
        const child = TodayHabitsPreview().props.children;
        const list = child.type(child.props).props.children[1];
        return list.props.children.find((row) => row.key === "C").props.children[0];
    };
    checkbox().props.onClick();
    await boundary.write;
    boundary.state.summary.data.goalsHabits.data.todayHabits.habits[2] = habit("C", true);
    assert.equal(checkbox().props["aria-checked"], true);
    checkbox().props.onClick();
    await boundary.write;
    assert.deepEqual(fetch.mock.calls.map(({ arguments: [path, options] }) => [path, options.method, JSON.parse(options.body).confirmBackdate]), [
        [`/api/goals-habits/habits/C/completions/${today}`, "PUT", false],
        [`/api/goals-habits/habits/C/completions/${today}`, "DELETE", false],
    ]);
    assert.equal(boundary.reloads, 2);
});

test("open goals display outcome, measurable and milestone progress with real detail links", () => {
    const base = { category: "HEALTH", status: "IN_PROGRESS", targetDate: today,
        progress: { percentage: null, visualPercent: null }, milestones: null };
    boundary.state.summary.data.goalsHabits.data.openGoals = [
        { ...base, id: "outcome", title: "Outcome goal", trackingType: "OUTCOME" },
        { ...base, id: "measure", title: "Measured goal", trackingType: "MEASURABLE", currentValue: "2.50", targetValue: "10.00", unit: "km",
            progress: { percentage: "25", visualPercent: 25 } },
        { ...base, id: "milestones", title: "Milestone goal", trackingType: "MILESTONE", milestones: { completed: 1, total: 2 },
            progress: { percentage: "50", visualPercent: 50 } },
    ];
    const html = render(OpenGoalsPreview);
    assert.equal((html.match(/<progress/g) ?? []).length, 2);
    assert.match(html, /href="\/goals-habits\/goals\/outcome".*Health.*In progress.*Target/);
    assert.match(html, /2\.50 \/ 10\.00 km.*25% complete.*1 \/ 2 milestones.*50% complete/);
    const milestone = boundary.state.summary.data.goalsHabits.data.openGoals[2];
    Object.assign(milestone, { milestones: { completed: 0, total: 0 }, progress: base.progress });
    assert.match(render(OpenGoalsPreview), /0 \/ 0 milestones/);
    assert.equal((render(OpenGoalsPreview).match(/<progress/g) ?? []).length, 1);
});

test("Career links, true zeroes and empty goals stay distinct from loading and partial failures", () => {
    assert.match(render(OpenGoalsPreview), /No open goals yet/);
    assert.match(render(CareerSnapshot), /Active applications<\/dt><dd[^>]*>0<.*No recent applications/);
    boundary.state.summary.data.career = ok({ activeApplicationCount: 3, submittedPreviousSevenDays: 2, recentApplications: [
        { id: "career", company: "Fixture Studio", role: "Designer", status: "NO_RESPONSE" },
    ] });
    assert.match(render(CareerSnapshot), /Active applications<\/dt><dd[^>]*>3<.*href="\/career\/applications\/career".*No response/);
    boundary.state.summary.data.goalsHabits = failed("Unable to load Goals & Habits.");
    assert.match(render(TodayHabitsPreview), /role="alert"/);
    assert.match(render(OpenGoalsPreview), /role="alert"/);
    assert.match(render(CareerSnapshot), /Fixture Studio/);
    boundary.state.summary.data.career = failed("Unable to load Career.");
    assert.match(render(CareerSnapshot), /role="alert">Unable to load Career/);
    boundary.state.summary.data = undefined;
    assert.match(render(CareerSnapshot), /Loading Career snapshot/);
    assert.doesNotMatch(render(CareerSnapshot), /Active applications/);
});

for (const count of [0,3,6,15]) {
 test(`habit preview is bounded to three of ${count} habits and retains exact total progress`, () => {
  const preview=boundary.state.summary.data.goalsHabits.data.todayHabits;
  Object.assign(preview,{eligibleCount:count,pendingCount:count,completedCount:0,habits:Array.from({length:count},(_,i)=>habit(String(i)))});
  const html=render(TodayHabitsPreview);
  assert.equal((html.match(/role="checkbox"/g)||[]).length,Math.min(3,count));
  if(count>3)assert.ok(html.includes('Showing 3 of '+count+' habits.'));
  else assert.doesNotMatch(html,/Showing 3 of/);
 });
}
