import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const key = Symbol.for("lifeos.habits-ui-tests");
const ref = 'globalThis[Symbol.for("lifeos.habits-ui-tests")]';
const state = globalThis[key] = { query: "", resource: {} };
const stubs = {
    "next/link": `import { createElement } from "${import.meta.resolve("react")}";
        export default function Link({ scroll, ...props }) { return createElement("a", props); }`,
    "next/navigation": `export const useRouter = () => ({ push() {}, replace() {} });
        export const useSearchParams = () => new URLSearchParams(${ref}.query);`,
    "../hooks/use-resource": `export const useGoalsHabitsResource = (_, path) =>
        new URL(path, "http://localhost").pathname.endsWith("/calendar") ? ${ref}.calendar ?? {} :
        new URL(path, "http://localhost").pathname.endsWith("/week") ? ${ref}.week ?? {} : ${ref}.resource;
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


const { HabitsPage } = await import("../src/features/goals-habits/components/habits-page.tsx");
const { HabitDetailPage } = await import("../src/features/goals-habits/components/habit-detail-page.tsx");
const markup = (component, props) => renderToStaticMarkup(React.createElement(component, props));

const current = { frequencyType: "WEEKLY_TARGET", lifecycleState: "ACTIVE", selectedWeekdays: [], weeklyTarget: 3, effectiveFrom: "2026-11-07" };
const pending = { ...current, weeklyTarget: 5, effectiveFrom: "2026-11-09" };
const habit = { id: "habit-1", name: "Read after work", category: "LEARNING", description: "Fifteen minutes",
    createdAt: "2026-11-07T00:00:00.000Z", updatedAt: "2026-11-07T00:00:00.000Z", version: 2,
    linkedGoal: { id: "goal-1", title: "Finish book" }, goalId: "goal-1", current, pending };

test("Habit list and detail show loading and request errors", () => {
    state.resource = {};
    assert.match(markup(HabitsPage), /Loading habits/);
    assert.match(markup(HabitDetailPage, { id: habit.id }), /Loading habits/);
    state.resource = { error: "Unable to fetch habits" };
    assert.match(markup(HabitsPage), /Unable to fetch habits/);
    assert.match(markup(HabitDetailPage, { id: habit.id }), /Unable to fetch habits/);
});

test("Empty views reflect the URL, with Active as the default", () => {
    state.resource = { owner: "owner", data: { habits: [], hasMore: false } };
    for (const [query, message] of [["", "No active habits."], ["view=PAUSED", "No paused habits."],
        ["view=ARCHIVED", "No archived habits."], ["view=ALL", "No habits yet."]]) {
        state.query = query;
        const html = markup(HabitsPage);
        assert.ok(html.includes(message));
        assert.match(html, /aria-current="page"/);
        assert.match(html, /Create habit/);
    }
});

test("Habit list retains its filter in page links and provides direct habit and goal links", () => {
    state.query = "view=ALL&offset=20";
    state.resource = { owner: "owner", data: { habits: [habit], hasMore: true } };
    const html = markup(HabitsPage);
    assert.ok(html.includes('/goals-habits/habits?view=ALL&amp;offset=40'));
    assert.ok(html.includes('/goals-habits/habits/habit-1'));
    assert.ok(html.includes('/goals-habits/goals/goal-1'));
    assert.match(html, /3 times per week/);
    assert.match(html, /5 times per week starting/);
});

test("Detail exposes lifecycle actions for the effective state only", () => {
    for (const [lifecycleState, actions] of [["ACTIVE", ["Pause", "Archive"]], ["PAUSED", ["Resume", "Archive"]],
        ["ARCHIVED", ["Restore"]]]) {
        state.resource = { owner: "owner", data: { habit: { ...habit, current: { ...current, lifecycleState } } } };
        const html = markup(HabitDetailPage, { id: habit.id });
        for (const action of ["Pause", "Resume", "Archive", "Restore"]) {
            assert.equal(html.includes(">" + action + "</button>"), actions.includes(action), action + " for " + lifecycleState);
        }
        assert.match(html, /Edit habit/);
        assert.match(html, /Delete habit/);
    }
});

test("Detail shows full selected weekdays and distinguishes an independent habit", () => {
    state.resource = { owner: "owner", data: { habit: { ...habit, linkedGoal: null, pending: null,
        current: { ...current, frequencyType: "SELECTED_DAYS", selectedWeekdays: [1, 7], weeklyTarget: null } } } };
    const html = markup(HabitDetailPage, { id: habit.id });
    assert.match(html, /Monday, Sunday/);
    assert.match(html, /Independent habit/);
    assert.doesNotMatch(html, /times per week/i);
});

test("Calendar renders completion, pause and future states and only actionable buttons", () => {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const today = currentMonth + "-03";
    state.calendar = { data: { today, days: [
        { date: currentMonth + "-01", state: "PAUSED", action: null, quotaReached: false },
        { date: currentMonth + "-02", state: "COMPLETED", action: "UNDO", quotaReached: false },
        { date: today, state: "SCHEDULED", action: "COMPLETE", quotaReached: false },
        { date: currentMonth + "-04", state: "FUTURE", action: null, quotaReached: false },
    ] } };
    const html = markup(HabitDetailPage, { id: habit.id });
    assert.match(html, /<table aria-label="[^"]+ habit calendar"/);
    assert.match(html, /aria-label="Undo completion for [^"]+, Completed"/);
    assert.match(html, /aria-current="date" aria-label="Complete habit for [^"]+, Scheduled"/);
    assert.match(html, /data-state="PAUSED"/);
    assert.match(html, /data-state="FUTURE"/);
    assert.doesNotMatch(html, /aria-label="Complete habit for [^"]+, Future"/);
});

test("Weekly tracker renders seven responsive cells with actionable, completed, and unavailable states", () => {
    state.query = "";
    state.resource = { owner: "owner", data: { habits: [], hasMore: false } };
    const dates = ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"];
    const days = (states) => dates.map((date, index) => ({ date, state: states[index],
        action: states[index] === "COMPLETED" ? "UNDO" : states[index] === "SCHEDULED" ? "COMPLETE" : null,
        quotaReached: states[index] === "FLEXIBLE",
    }));
    state.week = { data: { today: dates[5], dates, nextOffset: null, habits: [
        { id: "daily", name: "Read daily", completed: 1, total: 7, targetAchieved: false,
            days: days(["SCHEDULED", "SCHEDULED", "SCHEDULED", "SCHEDULED", "SCHEDULED", "COMPLETED", "FUTURE"]) },
        { id: "selected", name: "Run on Monday", completed: 0, total: 1, targetAchieved: false,
            days: days(["SCHEDULED", "UNSCHEDULED", "UNSCHEDULED", "UNSCHEDULED", "UNSCHEDULED", "UNSCHEDULED", "FUTURE"]) },
        { id: "weekly", name: "Practice twice", completed: 2, total: 2, targetAchieved: true,
            days: days(["COMPLETED", "FLEXIBLE", "FLEXIBLE", "FLEXIBLE", "FLEXIBLE", "COMPLETED", "FUTURE"]) },
    ] } };
    const html = markup(HabitsPage);
    assert.match(html, /Weekly Habit Tracker/);
    assert.match(html, /grid-cols-7/);
    assert.equal((html.match(/data-week-date=/g) ?? []).length, 21);
    assert.match(html, /<button[^>]*role="checkbox" aria-checked="true" aria-label="Read daily · [^"]*"/);
    assert.match(html, /<button[^>]*role="checkbox" aria-checked="false" aria-label="Read daily · [^"]*"/);
    assert.match(html, /aria-disabled="true" aria-label="Run on Monday · [^"]*Unscheduled"/);
    assert.match(html, /aria-disabled="true" aria-label="Practice twice · [^"]*Weekly target achieved"/);
    assert.match(html, /2 \/ 2/);
    assert.match(html, /Target Achieved/);
    assert.ok(html.includes('href="/goals-habits/habits/daily"'));
});
