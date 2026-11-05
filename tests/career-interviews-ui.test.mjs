import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const reactUrl = import.meta.resolve("react");
const key = Symbol.for("lifeos.interview-ui");
const ref = 'globalThis[Symbol.for("lifeos.interview-ui")]';
let frame;
const state = globalThis[key] = {
    query: "",
    resource: {},
    hooks: {
        useId: () => "interview-form",
        useState(initial) {
            const owner = frame, index = owner.index++;
            if (!(index in owner.values)) owner.values[index] = typeof initial === "function" ? initial() : initial;
            return [owner.values[index], (value) => {
                owner.values[index] = typeof value === "function" ? value(owner.values[index]) : value;
            }];
        },
        useRef(initial) { return state.hooks.useState(() => ({ current: initial }))[0]; },
        useEffect(setup, deps) {
            const index = frame.index++;
            if (!frame.effects[index]) {
                const owner = frame;
                owner.setups.push(() => { owner.effects[index] = setup(); });
            }
            void deps;
        },
    },
};
const stubs = {
    "next/link": `import {createElement} from "${reactUrl}"; export default function Link({scroll,...props}) {return createElement("a",props);}`,
    "next/navigation": `export const useSearchParams=()=>new URLSearchParams(${ref}.query);export const useRouter=()=>({push(){}});`,
};
registerHooks({
    resolve(specifier, context, nextResolve) {
        let source = stubs[specifier];
        if (specifier === "react" && /\/(interview-form\.tsx|use-career-request\.ts)$/.test(context.parentURL ?? "")) {
            source = `export const {useId,useState,useRef,useEffect}=${ref}.hooks;`;
        }
        if (specifier === "../hooks/use-career-request" && context.parentURL?.endsWith("/interviews-page.tsx")) {
            source = `export const useCareerResource=()=>${ref}.resource;`;
        }
        if (specifier === "../hooks/use-career-request" && context.parentURL?.endsWith("/interview-card.tsx")) {
            source = "export const useCareerMutation=()=>({pending:false});";
        }
        if (specifier === "@/lib/auth-client") source = "export const authClient={};";
        if (specifier === "./interview-form" && context.parentURL?.endsWith("/interview-card.tsx")) {
            source = `import {createElement} from "${reactUrl}";
                export const InterviewForm=({disabled})=>createElement("button",{disabled},"Edit round");
                export const interviewStatusOptions=["PLANNED","SCHEDULED","COMPLETED","CANCELLED"].map(value=>({value,label:value}));
                export const interviewTypeOptions=["TECHNICAL","HR","MANAGERIAL","SCREENING","ASSIGNMENT","OTHER"].map(value=>({value,label:value}));`;
        }
        if (source) return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
        const file = specifier.startsWith("@/") ? new URL(specifier.slice(2), root) :
            specifier.startsWith(".") && context.parentURL?.startsWith(root.href) ? new URL(specifier, context.parentURL) : null;
        if (file) {
            for (const extension of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
                if (existsSync(new URL(file.href + extension))) return nextResolve(file.href + extension, context);
            }
        }
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url.startsWith(root.href) && url.endsWith(".tsx")) return {
            format: "module", shortCircuit: true,
            source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
                compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText,
        };
        return nextLoad(url, context);
    },
});
const { InterviewForm } = await import("../src/features/career/components/interview-form.tsx");
const { InterviewCard } = await import("../src/features/career/components/interview-card.tsx");
const { InterviewsPage } = await import("../src/features/career/components/interviews-page.tsx");
const markup = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
const tick = () => new Promise((resolve) => setImmediate(resolve));
const row = {
    id: "round-1", applicationId: "application-1", roundNumber: 1, title: "Technical round",
    interviewType: "TECHNICAL", status: "SCHEDULED", scheduledAt: "2026-11-01T06:30:00.123Z",
    timeZone: "America/New_York", interviewerName: "Recruiter", meetingUrl: "https://example.invalid/meeting",
    preparationNotes: "Prepare architecture", questionsAsked: "Explain a tradeoff", feedback: "Useful feedback",
    createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
};
function hookFrame() {
    const owner = { values: [], index: 0, effects: [], setups: [] };
    return {
        render(call) {
            frame = owner; frame.index = 0;
            const result = call();
            for (const setup of frame.setups.splice(0)) setup();
            return result;
        },
        unmount() { owner.effects.forEach((cleanup) => cleanup?.()); },
    };
}
function nodes(tree) {
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    return React.isValidElement(tree) ? [tree, ...nodes(tree.props.children)] : [];
}
function find(tree, predicate) {
    const node = nodes(tree).find(predicate);
    assert.ok(node, "Expected form control");
    return node;
}
function formHarness(t, interview) {
    const root = hookFrame(), form = hookFrame();
    t.after(root.unmount);
    const results = [], requests = [];
    t.mock.method(globalThis, "fetch", (path, options) => new Promise((resolve) => requests.push({ path, ...options, resolve })));
    t.mock.method(globalThis, "FormData", function (values) { return { get: (key) => values[key] }; });
    const parent = () => root.render(() => InterviewForm({ applicationId: row.applicationId, interview, onChanged: (value) => results.push(value) }));
    parent().props.onOpenChange(true);
    const content = () => {
        const child = React.Children.toArray(parent().props.children).at(-1);
        return form.render(() => child.type(child.props));
    };
    const change = (label, value) => find(content(), ({ props }) => props.label === label).props.onChange(
        label === "IANA timezone" || label === "Date and time in selected timezone" ? { target: { value } } : value);
    const submit = (values) => find(content(), ({ type }) => type === "form").props.onSubmit({ preventDefault() {}, currentTarget: values });
    return { results, requests, parent, content, change, submit };
}

test("interview cards expose exact timezone, meeting link, notes and lifecycle-safe actions in a mobile layout", () => {
    const application = { company: "Company", role: "Engineer", archivedAt: null };
    const html = markup(InterviewCard, { interview: row, application, onChanged() {} });
    assert.match(html, /1 Nov 2026, 1:30 am/);
    assert.match(html, /America\/New_York/);
    assert.match(html, /UTC-05:00/);
    assert.match(html, /href="https:\/\/example\.invalid\/meeting"/);
    assert.match(html, /application-1#interview-round-1/);
    assert.match(html, /Prepare architecture.*Explain a tradeoff.*Useful feedback/);
    assert.match(html, /Cancel round/);
    assert.doesNotMatch(html, /Remove erroneous round|<table|overflow-x/);
    const completed = markup(InterviewCard, { interview: { ...row, status: "COMPLETED" }, application, onChanged() {} });
    assert.doesNotMatch(completed, /Cancel round|Remove erroneous round/);
    const planned = markup(InterviewCard, { interview: { ...row, status: "PLANNED" }, application, onChanged() {} });
    assert.match(planned, /Remove erroneous round/);
});

test("overview shows empty, loading, error and cursor pagination states with responsive cards", () => {
    state.resource = {};
    assert.match(markup(InterviewsPage), /Loading interviews/);
    state.resource = { error: "Interview read failed", reload() {} };
    assert.match(markup(InterviewsPage), /Interview read failed.*Retry/);
    state.resource = { data: { interviews: [], nextCursor: null } };
    assert.match(markup(InterviewsPage), /No interviews match this view/);
    state.query = "view=all&company=Company";
    state.resource = { data: { interviews: [{ ...row, application: { company: "Company", role: "Engineer", archivedAt: null } }], nextCursor: '{"scheduledAt":null,"id":"round-1"}' } };
    const html = markup(InterviewsPage);
    assert.match(html, /lg:grid-cols-2/);
    assert.match(html, /Interview pages.*Next page/);
    assert.match(html, /company=Company/);
    assert.doesNotMatch(html, /<table/);
    state.query = "";
});

test("form rejects DST gaps and ambiguous times, preserves the selected instant and prevents duplicate submits", async (t) => {
    const h = formHarness(t);
    const values = { title: "DST round", roundNumber: "2", preparationNotes: "Prepare", feedback: "Feedback" };
    h.change("Interview status", "SCHEDULED");
    h.change("IANA timezone", "America/New_York");
    h.change("Date and time in selected timezone", "2026-03-08T02:30");
    h.submit(values);
    assert.equal(h.requests.length, 0);
    assert.ok(find(h.content(), ({ props }) => props.label === "Date and time in selected timezone").props.error);
    h.change("Date and time in selected timezone", "2026-11-01T01:30");
    h.submit(values);
    assert.equal(h.requests.length, 0);
    const occurrence = find(h.content(), ({ props }) => props.label?.startsWith("This clock time occurs twice"));
    occurrence.props.onChange(occurrence.props.options[1].value);
    h.submit(values);
    h.submit(values);
    assert.equal(h.requests.length, 1);
    const sent = JSON.parse(h.requests[0].body);
    assert.equal(sent.scheduledAt, "2026-11-01T06:30:00.000Z");
    assert.equal(sent.timeZone, "America/New_York");
    assert.equal(sent.feedback, "Feedback");
    assert.ok(find(h.content(), ({ props }) => props.type === "submit").props.disabled);
    h.requests[0].resolve(Response.json({ interview: row }, { status: 201 }));
    await tick();
    assert.deepEqual(h.results, ["saved"]);
    assert.equal(h.parent().props.open, false);
});

test("duplicate-round conflicts keep the form open while stale edit conflicts request a refresh", async (t) => {
    const h = formHarness(t, row);
    assert.equal(find(h.content(), ({ props }) => props.label === "Date and time in selected timezone").props.value, "2026-11-01T01:30:00.123");
    const values = { roundNumber: "2", title: "Edited round", feedback: "Keep feedback" };
    h.submit(values);
    h.requests[0].resolve(Response.json({ error: "DUPLICATE_ROUND", message: "Round already exists" }, { status: 409 }));
    await tick();
    assert.equal(h.parent().props.open, true);
    assert.ok(find(h.content(), ({ props }) => props.role === "alert" && props.children === "Round already exists"));
    assert.deepEqual(h.results, []);
    h.submit(values);
    assert.equal(JSON.parse(h.requests[1].body).expectedUpdatedAt, row.updatedAt);
    h.requests[1].resolve(Response.json({ error: "CONCURRENT_MODIFICATION", message: "Refresh" }, { status: 409 }));
    await tick();
    assert.deepEqual(h.results, ["conflict"]);
    assert.equal(h.parent().props.open, false);
});
