import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const reactUrl = import.meta.resolve("react");
const key = Symbol.for("lifeos.follow-up-ui");
const ref = 'globalThis[Symbol.for("lifeos.follow-up-ui")]';
let frame;
const state = globalThis[key] = {
    query: "", resource: {},
    hooks: {
        useId: () => "follow-up-form",
        useSyncExternalStore: () => "Asia/Kolkata",
        useState(initial) {
            if (!frame) return [typeof initial === "function" ? initial() : initial, () => {}];
            const owner = frame, index = owner.index++;
            if (!(index in owner.values)) owner.values[index] = typeof initial === "function" ? initial() : initial;
            return [owner.values[index], (value) => { owner.values[index] = typeof value === "function" ? value(owner.values[index]) : value; }];
        },
        useRef(initial) { return state.hooks.useState(() => ({ current: initial }))[0]; },
        useEffect(setup) {
            const index = frame.index++;
            if (!frame.effects[index]) { const owner = frame; owner.setups.push(() => { owner.effects[index] = setup(); }); }
        },
    },
};
registerHooks({
    resolve(specifier, context, nextResolve) {
        let source;
        if (specifier === "./application-form" && context.parentURL?.endsWith("/overview-page.tsx")) source = `import {createElement} from "${reactUrl}";export const ApplicationForm=()=>createElement("button",null,"Add application");`;
        if (specifier === "next/link") source = `import {createElement} from "${reactUrl}";export default function Link({scroll,...props}){return createElement("a",props);}`;
        if (specifier === "next/navigation") source = `export const useSearchParams=()=>new URLSearchParams(${ref}.query);export const useRouter=()=>({push(){}});`;
        if (specifier === "react" && /\/(application-follow-up\.tsx|follow-ups-page\.tsx|overview-page\.tsx|trend-range-select\.tsx|use-career-request\.ts)$/.test(context.parentURL ?? "")) {
            source = `export const {useId,useState,useRef,useEffect,useSyncExternalStore}=${ref}.hooks;`;
        }
        if (specifier === "../hooks/use-career-request" && /\/(follow-ups-page|overview-page)\.tsx$/.test(context.parentURL ?? "")) source = `export const useCareerResource=()=>${ref}.resource;`;
        if (specifier === "@/lib/auth-client") source = "export const authClient={};";
        if (source) return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
        const file = specifier.startsWith("@/") ? new URL(specifier.slice(2), root) :
            specifier.startsWith(".") && context.parentURL?.startsWith(root.href) ? new URL(specifier, context.parentURL) : null;
        if (file) for (const extension of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
            if (existsSync(new URL(file.href + extension))) return nextResolve(file.href + extension, context);
        }
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url.startsWith(root.href) && url.endsWith(".tsx")) return { format: "module", shortCircuit: true,
            source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
                compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText };
        return nextLoad(url, context);
    },
});
const { ApplicationFollowUp, FollowUpActions } = await import("../src/features/career/components/application-follow-up.tsx");
const { FollowUpsPage } = await import("../src/features/career/components/follow-ups-page.tsx");
const { ApplicationActivity } = await import("../src/features/career/components/overview-charts.tsx");
const { TrendRangeSelect } = await import("../src/components/ui/trend-range-select.tsx");
const { CareerOverviewPage } = await import("../src/features/career/components/overview-page.tsx");
const row = { id: "app-1", company: "Fixture company", role: "Engineer", location: "Kolkata", status: "APPLIED",
    nextFollowUpOn: "2026-11-06", followUpNote: "Ask about next steps", updatedAt: "2026-11-06T00:00:00.000Z", archivedAt: null };
const markup = (Component, props) => { frame = null; return renderToStaticMarkup(React.createElement(Component, props)); };
const tick = () => new Promise((resolve) => setImmediate(resolve));
test("Career overview renders summaries, loading, errors, empty charts and nine status links", () => {
    state.resource = {};
    assert.match(markup(CareerOverviewPage), /Loading Career overview/);
    state.resource = { error: "Overview failed", reload() {} };
    assert.match(markup(CareerOverviewPage), /Overview failed.*Retry/);
    const statuses = ["INTERESTED", "APPLIED", "SCREENING", "INTERVIEW", "OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN", "NO_RESPONSE"];
    state.resource = { data: { timeZone: "Asia/Kolkata", today: "2026-11-06", totalTrackedCount: 0, appliedTodayCount: 0,
        activeApplicationCount: 0, responseApplicationCount: 0, statusCounts: Object.fromEntries(statuses.map(s => [s, 0])),
        trend: [{ date: "2026-11-06", count: 0 }], recentApplications: [] } };
    const html = markup(CareerOverviewPage);
    assert.match(html, /No applications tracked yet/); assert.match(html, /No recent applications/);
    assert.match(html, /No applications submitted in the last 30 days/);
    for (const label of ["Total Tracked", "Applied Today", "Active Applications", "Interviews / Response"]) assert.ok(html.includes(label));
    for (const status of statuses) assert.ok(html.includes(`/career/applications?status=${status}`));
    assert.doesNotMatch(html, /View Applications|Career quick actions/); assert.match(html, /Add application/);
    assert.match(html, /aria-label="Overview actions"/);
    assert.doesNotMatch(html, /href="\/career\/(pipeline|interviews|follow-ups)/);
    assert.match(html, /grid-cols-2/); assert.doesNotMatch(html, /overflow-x/);
    state.resource.data.totalTrackedCount = 1;
    state.resource.data.recentApplications = [{ id: "recent", company: "Recently updated company", role: "Engineer", status: "OFFER", appliedOn: "2026-11-06" }];
    const populated = markup(CareerOverviewPage);
    assert.match(populated, /Recently updated company/); assert.match(populated, /href="\/career\/applications\/recent"/);
    assert.match(populated, /datetime="2026-11-06"/i);
    assert.doesNotMatch(populated, /Upcoming interviews|Follow-up reminders|Scheduled from now|Recent activity/);
});

test("activity chart renders every selected day including zeros and reuses the Health range options", () => {
    const trend = Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 8, 8 + i)).toISOString().slice(0, 10), count: i === 59 ? 2 : 0 }));
    for (const days of [7, 15, 30, 60]) {
        const html = markup(ApplicationActivity, { trend, days, onRangeChange() {} });
        assert.match(html, new RegExp(`2 applications submitted in the last ${days} days`));
        assert.equal((html.match(/<th scope="row">/g) ?? []).length, days);
        assert.match(html, /<td>0<\/td>/);
    }
    const health = TrendRangeSelect({ value: 30, onChange() {} });
    const career = TrendRangeSelect({ value: 30, onChange() {}, maxDays: 60 });
    assert.deepEqual(health.props.options.map(option => option.label), ["1 Week", "15 Days", "30 Days", "60 Days", "90 Days"]);
    assert.deepEqual(career.props.options.map(option => option.label), ["1 Week", "15 Days", "30 Days", "60 Days"]);

});
function hookFrame() {
    const owner = { values: [], index: 0, effects: [], setups: [] };
    return { render(call) {
        frame = owner; owner.index = 0;
        try { const result = call(); for (const setup of owner.setups.splice(0)) setup(); return result; }
        finally { frame = null; }
    }, unmount() { owner.effects.forEach((cleanup) => cleanup?.()); } };
}
function nodes(tree) {
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    return React.isValidElement(tree) ? [tree, ...nodes(tree.props.children)] : [];
}
function find(tree, predicate) { const node = nodes(tree).find(predicate); assert.ok(node, "Expected follow-up control"); return node; }
function formHarness(t, action = "Edit follow-up", application = row) {
    const parent = hookFrame(), child = hookFrame(), results = [], requests = [];
    t.after(child.unmount);
    t.mock.method(globalThis, "fetch", (path, options) => new Promise((resolve) => requests.push({ path, ...options, resolve })));
    const root = () => parent.render(() => FollowUpActions({ application, onChanged: (change) => results.push(change) }));
    find(root(), ({ props }) => props.children === action).props.onClick();
    const content = () => { const editor = find(root(), ({ type }) => type?.name === "FollowUpEditor"); return child.render(() => editor.type(editor.props)); };
    const submit = () => find(content(), ({ type }) => type === "form").props.onSubmit({ preventDefault() {} });
    const change = (label, value) => find(content(), ({ props }) => props.label === label).props.onChange(label === "Follow-up note" ? { target: { value } } : value);
    return { root, content, submit, change, requests, results };
}

test("dedicated details section shows dates, notes and read-only archived actions", () => {
    const html = markup(ApplicationFollowUp, { application: row, disabled: false, onChanged() {} });
    assert.match(html, /Next follow-up date: .*6 Nov 2026/); assert.match(html, /Ask about next steps/);
    assert.match(html, /Edit follow-up.*Mark completed.*Clear follow-up/);
    const archived = markup(ApplicationFollowUp, { application: { ...row, archivedAt: row.updatedAt }, onChanged() {} });
    assert.match(archived, /Restore this application/); assert.equal((archived.match(/disabled=""/g) ?? []).length, 3);
    const empty = markup(ApplicationFollowUp, { application: { ...row, nextFollowUpOn: null, followUpNote: null }, onChanged() {} });
    assert.match(empty, /No pending follow-up/); assert.match(empty, /Schedule follow-up/);
});

test("queue renders URL-backed views, loading, error, empty and paginated responsive cards", () => {
    state.resource = {}; assert.match(markup(FollowUpsPage), /Loading follow-ups/);
    state.resource = { error: "Read failed", reload() {} }; assert.match(markup(FollowUpsPage), /Read failed.*Retry/);
    state.resource = { data: { today: "2026-11-06", timeZone: "Asia/Kolkata", followUps: [], nextCursor: null } };
    assert.match(markup(FollowUpsPage), /No pending follow-ups in this view/);
    state.query = "view=TODAY&timeZone=Asia%2FKolkata&after=old";
    state.resource.data.followUps = [row]; state.resource.data.nextCursor = '{"date":"2026-11-06","id":"app-1"}';
    const html = markup(FollowUpsPage);
    assert.match(html, /aria-current="page"[^>]*>Due Today/);
    assert.match(html, /Fixture company.*Engineer.*Kolkata.*Applied.*Due Today/s);
    assert.match(html, /app-1#follow-up/); assert.match(html, /First page.*Next page/s);
    assert.match(html, /lg:grid-cols-2/); assert.doesNotMatch(html, /<table|overflow-x/);
    state.query = "";
});

test("form validation and pending guard prevent duplicate scheduling and preserve precise calendar dates", async (t) => {
    const h = formHarness(t, "Schedule follow-up", { ...row, nextFollowUpOn: null });
    h.submit(); assert.equal(h.requests.length, 0); assert.ok(find(h.content(), ({ props }) => props.role === "alert"));
    h.change("Follow-up date", new Date(2028, 1, 29)); h.change("Follow-up note", "New note");
    h.submit(); h.submit(); assert.equal(h.requests.length, 1);
    assert.equal(JSON.parse(h.requests[0].body).nextFollowUpOn, "2028-02-29");
    assert.equal(JSON.parse(h.requests[0].body).expectedUpdatedAt, row.updatedAt);
    assert.ok(find(h.content(), ({ props }) => props.type === "submit").props.disabled);
    h.requests[0].resolve(Response.json({ application: row })); await tick();
    assert.deepEqual(h.results, ["saved"]); assert.ok(!nodes(h.root()).some(({ type }) => type?.name === "FollowUpEditor"));
});

test("failed edits retain values while 409 requests a refresh without retrying", async (t) => {
    const h = formHarness(t); h.change("Follow-up note", "Unsaved candidate"); h.submit();
    h.requests[0].resolve(Response.json({ error: "INTERNAL_SERVER_ERROR", message: "Save failed" }, { status: 500 })); await tick();
    assert.equal(find(h.content(), ({ props }) => props.label === "Follow-up note").props.value, "Unsaved candidate");
    assert.ok(find(h.content(), ({ props }) => props.role === "alert" && props.children === "Career Tracker is unavailable. Try again."));
    h.submit(); h.requests[1].resolve(Response.json({ error: "CONCURRENT_MODIFICATION", message: "Refresh" }, { status: 409 })); await tick();
    assert.deepEqual(h.results, ["conflict"]); assert.equal(h.requests.length, 2);
});

test("completion and clearing require explicit action and clear through DELETE", async (t) => {
    for (const [action, change] of [["Mark completed", "completed"], ["Clear follow-up", "cleared"]]) {
        await t.test(action, async (t) => {
            const h = formHarness(t, action); assert.equal(h.requests.length, 0);
            assert.ok(find(h.content(), ({ type }) => type?.name === "DialogDescription"));
            h.submit(); h.submit(); assert.equal(h.requests.length, 1); assert.equal(h.requests[0].method, "DELETE");
            assert.deepEqual(JSON.parse(h.requests[0].body), { expectedUpdatedAt: row.updatedAt });
            h.requests[0].resolve(Response.json({ application: { ...row, nextFollowUpOn: null, followUpNote: null } })); await tick();
            assert.deepEqual(h.results, [change]);
        });
    }
});

test("successful queue mutation and stale conflict both refresh the current queue", () => {
    let reloads = 0;
    state.resource = { owner: "owner", reload: () => reloads++, data: { today: "2026-11-06", timeZone: "Asia/Kolkata", followUps: [row], nextCursor: null } };
    const h = hookFrame();
    const tree = () => h.render(FollowUpsPage);
    find(tree(), ({ type }) => type === FollowUpActions).props.onChanged("completed");
    assert.equal(reloads, 1); assert.match(renderToStaticMarkup(tree()), /No completion history is stored/);
    find(tree(), ({ type }) => type === FollowUpActions).props.onChanged("conflict");
    assert.equal(reloads, 2); assert.match(renderToStaticMarkup(tree()), /latest data is being refreshed/);
});
