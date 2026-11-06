import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const key = Symbol.for("lifeos.career-ui-tests");
const ref = 'globalThis[Symbol.for("lifeos.career-ui-tests")]';
const reactUrl = import.meta.resolve("react");
let frame;
const state = globalThis[key] = {
    session: { data: { user: { id: "owner" } }, isPending: false },
    query: "",
    navigations: [],
    resource: {},
    hooks: {
        useId: () => "career-test",
        useState(initial) {
            const owner = frame;
            const index = owner.index++;
            if (!(index in owner.values)) owner.values[index] = typeof initial === "function" ? initial() : initial;
            return [owner.values[index], (value) => {
                owner.values[index] = typeof value === "function" ? value(owner.values[index]) : value;
            }];
        },
        useRef(initial) { return state.hooks.useState(() => ({ current: initial }))[0]; },
        useEffect(setup, deps) {
            const index = frame.index++;
            const previous = frame.effects[index];
            if (!previous || deps.some((dep, at) => !Object.is(dep, previous.deps[at]))) {
                frame.effects[index] = { deps, cleanup: previous?.cleanup };
                const owner = frame;
                frame.setup.push(() => {
                    previous?.cleanup?.();
                    owner.effects[index].cleanup = setup();
                });
            }
        },
    },
};
const stubs = {
    "next/link": `import { createElement } from "${reactUrl}";
        export default function Link({ scroll, ...props }) { return createElement("a", props); }`,
    "next/navigation": `export const useRouter = () => ({ push(...args) { ${ref}.navigations.push(args); } });
        export const usePathname = () => ${ref}.pathname ?? "/career/applications";
        export const useSearchParams = () => new URLSearchParams(${ref}.query);`,
    "@/lib/auth-client": `export const authClient = { useSession: () => ${ref}.session };`,
};

registerHooks({
    resolve(specifier, context, nextResolve) {
        let mock = stubs[specifier];
        if (specifier === "react" && /\/(application-form\.tsx|application-filters\.tsx|application-status-dialog\.tsx|use-career-request\.ts)$/.test(context.parentURL ?? "")) {
            mock = `export const {useId, useState, useRef, useEffect} = ${ref}.hooks;`;
        }
        if (specifier === "../hooks/use-career-request" && /\/(applications-page|application-detail-page|pipeline-page)\.tsx$/.test(context.parentURL ?? "")) {
            mock = `export const useCareerResource = () => ${ref}.resource;`;
        }
        if (specifier === "./application-filters" && context.parentURL?.endsWith("/applications-page.tsx")) {
            mock = `export const ApplicationFilters = () => null;`;
        }
        if (specifier === "./application-form" && context.parentURL?.endsWith("/application-detail-page.tsx")) {
            mock = `import { createElement } from "${reactUrl}";
                export const ApplicationForm = () => createElement("button", null, "Edit application");`;
        }
        if (specifier === "./application-interviews" && context.parentURL?.endsWith("/application-detail-page.tsx")) {
            mock = `export const interviewChangeMessages = {saved:"Interview saved.", conflict:"Refresh interviews", removed:"Removed"};
                export const ApplicationInterviews = () => null;`;
        }
        if (specifier === "./application-status-dialog" && /\/(pipeline-page|application-detail-page)\.tsx$/.test(context.parentURL ?? "")) {
            mock = `import { createElement } from "${reactUrl}";
                export const careerStatusMessages = { updated: "Application status saved.", unchanged: "Unchanged", conflict: "Review latest data" };
                export const ApplicationStatusDialog = (props) => {
                    ${ref}.statusProps = props;
                    return createElement("button", { disabled: props.disabled }, "Edit status");
                };`;
        }
        if (specifier === "../hooks/use-career-request" && context.parentURL?.endsWith("/application-archive.tsx")) {
            mock = "export const useCareerMutation = () => ({ pending: false });";
        }
        if (mock) return { url: `data:text/javascript,${encodeURIComponent(mock)}`, shortCircuit: true };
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

const { ApplicationForm } = await import("../src/features/career/components/application-form.tsx");
const { ApplicationFilters } = await import("../src/features/career/components/application-filters.tsx");
const { ApplicationList } = await import("../src/features/career/components/application-list.tsx");
const { ApplicationsPage } = await import("../src/features/career/components/applications-page.tsx");
const { ApplicationDetailPage } = await import("../src/features/career/components/application-detail-page.tsx");
const { useCareerResource } = await import("../src/features/career/hooks/use-career-request.ts");
const { PipelineGroups, PipelinePage } = await import("../src/features/career/components/pipeline-page.tsx");
const { ApplicationStatusDialog } = await import("../src/features/career/components/application-status-dialog.tsx");
const { CareerNavigation } = await import("../src/features/career/components/career-navigation.tsx");
const tick = () => new Promise((resolve) => setImmediate(resolve));
const markup = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const row = {
    id: "application-1", company: "Example Company", role: "Platform Engineer",
    location: "Bengaluru", status: "APPLIED", appliedOn: "2028-01-01", archivedAt: null, workMode: "Remote",
};

function hookFrame() {
    const owner = { values: [], effects: [], setup: [] };
    return {
        render(call) {
            frame = owner;
            owner.index = 0;
            const result = call();
            for (const setup of owner.setup.splice(0)) setup();
            return result;
        },
        unmount() { owner.effects.forEach(({ cleanup }) => cleanup?.()); },
    };
}

function nodes(tree) {
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    return React.isValidElement(tree) ? [tree, ...nodes(tree.props.children)] : [];
}

test("application listing renders a desktop table and separate mobile cards with details and archive controls", () => {
    const html = markup(ApplicationList, { applications: [row], archived: false, filtered: false, onChanged() {} });
    assert.match(html, /hidden[^"]*lg:block[^>]*><table/);
    assert.match(html, /<ul class="space-y-3 lg:hidden"/);
    assert.equal((html.match(/href="\/career\/applications\/application-1"/g) ?? []).length, 2);
    assert.equal((html.match(/aria-label="Archive Platform Engineer at Example Company"/g) ?? []).length, 2);
    assert.match(html, /Bengaluru/);
    assert.match(html, /Remote/);
    assert.match(html, /Applied 1 Jan 2028/);
    assert.doesNotMatch(html, /overflow-x-auto/);
});

test("pipeline has all nine stages, correct cards, responsive columns and explicit status actions", () => {
    const applications = ["INTERESTED", "APPLIED", "SCREENING", "INTERVIEW", "OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN", "NO_RESPONSE"]
        .map((status, index) => ({ ...row, status, id: String(index), role: status }));
    const html = markup(PipelineGroups, { applications, onChanged() {} });
    assert.equal((html.match(/<section /g) ?? []).length, 9);
    for (const { status, id } of applications) {
        assert.ok(html.includes(`href="/career/applications/${id}">${status}</a>`));
    }
    assert.equal((html.match(/>Edit status<\/button>/g) ?? []).length, 9);
    assert.match(html, /md:grid-cols-2 xl:grid-cols-4/);
    assert.doesNotMatch(html, /overflow-x|grid-cols-8/);
    state.resource = { data: [], owner: "owner" };
    const empty = markup(PipelinePage);
    assert.match(empty, /No active applications yet/);
    assert.equal((empty.match(/No applications in this stage/g) ?? []).length, 9);
    state.resource = {};
    assert.match(markup(PipelinePage), /Loading all applications/);
    state.resource = { error: "Failed pipeline", reload() {} };
    assert.match(markup(PipelinePage), /Failed pipeline.*Retry/);
});

test("Career navigation exposes only Overview and Applications", () => {
    state.pathname = "/career";
    const overview = markup(CareerNavigation);
    assert.match(overview, /href="\/career" aria-current="page"/);
    assert.doesNotMatch(overview, /href="\/career\/(pipeline|interviews|follow-ups)"/);
    state.pathname = "/career/applications/example";
    assert.match(markup(CareerNavigation), /href="\/career\/applications" aria-current="page"/);
    state.pathname = undefined;
});

test("application page distinguishes loading, retryable errors, and filtered and unfiltered empty states", () => {
    state.resource = {};
    assert.match(markup(ApplicationsPage), /role="status".*Loading applications/);
    state.resource = { error: "Could not load", reload() {} };
    assert.match(markup(ApplicationsPage), /role="alert"[^>]*>Could not load/);
    assert.match(markup(ApplicationsPage), />Retry<\/button>/);
    state.resource = { data: { applications: [], hasMore: false } };
    assert.match(markup(ApplicationsPage), /No applications yet/);
    state.query = "q=engineer&offset=20";
    const filtered = markup(ApplicationsPage);
    assert.match(filtered, /No matching applications/);
    assert.match(filtered, /href="\/career\/applications\?q=engineer"/);
    state.query = "archived=true";
    assert.match(markup(ApplicationsPage), /No archived applications/);
    state.query = "";
});

test("detail shows archived records, precise compensation and a read-only status timeline", () => {
    state.resource = { data: { application: {
        ...row,
        archivedAt: "2028-01-03T09:00:00.000Z",
        employmentType: "Full-time",
        jobUrl: "https://example.invalid/job",
        expectedSalaryMin: null,
        expectedSalaryMax: "9999999999999999.99",
        salaryCurrency: "INR",
        recruiterEmail: "recruiter@example.invalid",
        resumeLabel: "Platform resume",
        nextFollowUpOn: "2028-01-04",
        statusHistory: [
            { id: "1", fromStatus: null, toStatus: "INTERESTED", changedAt: "2028-01-01T09:00:00.000Z" },
            { id: "2", fromStatus: "INTERESTED", toStatus: "APPLIED", changedAt: "2028-01-02T09:00:00.000Z" },
        ],
    } } };
    const html = markup(ApplicationDetailPage, { id: row.id });
    assert.match(html, /Status history.*Created as.*Interested.*datetime="2028-01-02T09:00:00.000Z"/i);
    assert.match(html, /INR 9999999999999999\.99/);
    assert.doesNotMatch(html, /Minimum salary/);
    assert.doesNotMatch(html, /Next follow-up date|Interview rounds|Add interview|Mark completed|Schedule follow-up/);
    assert.match(html, /<h1[^>]*>Example Company<\/h1>/);
    assert.match(html, /recruiter@example\.invalid/);
    assert.match(html, /Platform resume/);
    assert.match(html, /href="https:\/\/example\.invalid\/job"/);
    assert.match(html, /aria-label="Restore Platform Engineer at Example Company"/);
    assert.doesNotMatch(html, /Change status|Move to/);
});

test("the resource aborts superseded requests, ignores late responses, and can retry failures", async (t) => {
    const requests = [];
    t.mock.method(globalThis, "fetch", (path, options) => new Promise((resolve) => requests.push({ path, ...options, resolve })));
    const owner = hookFrame();
    t.after(owner.unmount);
    const read = (path) => owner.render(() => useCareerResource(path));
    assert.equal(read("/old").data, undefined);
    assert.equal(read("/new").data, undefined);
    assert.equal(requests[0].signal.aborted, true);
    requests[1].resolve(Response.json({ message: "Access denied" }, { status: 403 }));
    requests[0].resolve(Response.json({ applications: [row] }));
    await tick();
    const failure = read("/new");
    assert.equal(failure.data, undefined);
    assert.equal(failure.error, "Access denied");
    failure.reload();
    assert.equal(read("/new").error, undefined);
    requests[2].resolve(Response.json({ applications: [] }));
    await tick();
    assert.deepEqual(read("/new").data, { applications: [] });
    state.session = { data: { user: { id: "different-owner" } }, isPending: false };
    assert.equal(read("/new").data, undefined);
    state.session = { data: { user: { id: "owner" } }, isPending: false };
});

test("status dialog confirms closed-state corrections, prevents duplicate submissions and refreshes 409 conflicts", async (t) => {
    const dialog = hookFrame();
    const form = hookFrame();
    const results = [];
    const requests = [];
    t.after(dialog.unmount);
    t.mock.method(globalThis, "fetch", (path, options) => new Promise((resolve) => requests.push({ path, ...options, resolve })));
    let application = { ...row, status: "ACCEPTED", statusVersion: 4 };
    const parent = () => dialog.render(() => ApplicationStatusDialog({ application, onChanged: (result) => results.push(result) }));
    function open() { parent().props.onOpenChange(true); }
    const content = () => {
        const child = React.Children.toArray(parent().props.children).at(-1);
        return form.render(() => child.type(child.props));
    };
    const select = (value) => nodes(content()).find(({ props }) => props.label === "New status").props.onChange(value);
    const submit = () => nodes(content()).find(({ type }) => type === "form").props.onSubmit({ preventDefault() {} });
    open();
    select("APPLIED");
    submit();
    assert.equal(requests.length, 0);
    assert.ok(nodes(content()).find(({ props }) => props.role === "alert" && /Confirm/.test(props.children)));
    nodes(content()).find(({ props }) => props.type === "checkbox").props.onChange({ target: { checked: true } });
    submit();
    submit();
    assert.equal(requests.length, 1);
    assert.deepEqual(JSON.parse(requests[0].body), { status: "APPLIED", expectedStatusVersion: 4, confirmReopen: true });
    assert.ok(nodes(content()).find(({ props }) => props.type === "submit" && props.disabled));
    requests[0].resolve(Response.json({ application: { ...application, status: "APPLIED", statusVersion: 5 } }));
    await tick();
    assert.deepEqual(results, ["updated"]);
    assert.equal(parent().props.open, false);

    application = { ...row, statusVersion: 5 };
    open();
    select("OFFER");
    submit();
    requests[1].resolve(Response.json({ error: "CONCURRENT_MODIFICATION", message: "Refresh" }, { status: 409 }));
    await tick();
    assert.deepEqual(results, ["updated", "conflict"]);
    assert.equal(parent().props.open, false);
    assert.equal(requests.length, 2);

    open();
    select("APPLIED");
    submit();
    requests[2].resolve(Response.json({ application }));
    await tick();
    assert.equal(results.at(-1), "unchanged");

    open();
    select("INTERESTED");
    submit();
    assert.deepEqual(JSON.parse(requests[3].body), { status: "INTERESTED", expectedStatusVersion: 5, confirmReopen: false });
    requests[3].resolve(Response.json({ application: { ...application, status: "INTERESTED", statusVersion: 6 } }));
    await tick();
    assert.equal(results.at(-1), "updated");
});

test("resource refresh retains the current page data and loads updated history without navigation", async (t) => {
    const requests = [];
    t.mock.method(globalThis, "fetch", (path, options) => new Promise((resolve) => requests.push({ path, ...options, resolve })));
    const owner = hookFrame();
    t.after(owner.unmount);
    const read = () => owner.render(() => useCareerResource("/api/career/applications/example"));
    read();
    requests[0].resolve(Response.json({ application: { status: "APPLIED", statusHistory: [1] } }));
    await tick();
    const before = read();
    before.reload();
    const refreshing = read();
    assert.deepEqual(refreshing.data, before.data);
    assert.equal(refreshing.refreshing, true);
    requests[1].resolve(Response.json({ application: { status: "OFFER", statusHistory: [1, 2] } }));
    await tick();
    assert.deepEqual(read().data, { application: { status: "OFFER", statusHistory: [1, 2] } });
    assert.equal(read().refreshing, false);
});

test("detail status callback refreshes data and updated badges and history render together", () => {
    let reloads = 0;
    const application = { ...row, statusVersion: 0, statusHistory: [] };
    state.resource = { owner: "owner", data: { application }, reload() { reloads++; } };
    markup(ApplicationDetailPage, { id: row.id });
    state.statusProps.onChanged("updated");
    assert.equal(reloads, 1);
    state.resource.data.application = {
        ...application, status: "OFFER", statusVersion: 1,
        statusHistory: [{ id: "history", fromStatus: "APPLIED", toStatus: "OFFER", changedAt: "2028-01-01T10:00:00Z" }],
    };
    const html = markup(ApplicationDetailPage, { id: row.id });
    assert.match(html, /Status history.*Applied.*Offer/);
    assert.equal((html.match(/>Offer<\/span>/g) ?? []).length, 2);
});

test("application form validates before submitting, blocks duplicate writes, and keeps errors available for retry", async (t) => {
    const dialog = hookFrame();
    const form = hookFrame();
    const saved = [];
    const requests = [];
    t.after(dialog.unmount);
    t.mock.method(globalThis, "fetch", (path, options) => new Promise((resolve) => requests.push({ path, ...options, resolve })));
    t.mock.method(globalThis, "FormData", function (values) { return { get: (name) => values[name] }; });
    const parent = () => dialog.render(() => ApplicationForm({ onSaved: (value) => saved.push(value) }));
    parent().props.onOpenChange(true);
    const content = () => {
        const child = React.Children.toArray(parent().props.children).at(-1);
        return form.render(() => child.type(child.props));
    };
    const submit = (tree, values) => nodes(tree).find(({ type }) => type === "form").props.onSubmit({
        preventDefault() {}, currentTarget: values,
    });
    submit(content(), { company: "", role: "", expectedSalaryMin: "1.001" });
    assert.equal(requests.length, 0);
    assert.ok(nodes(content()).find(({ props }) => props.name === "expectedSalaryMin" && props.error));
    const values = { company: " Example Company ", role: "Engineer", expectedSalaryMin: "9999999999999999.99", salaryCurrency: "inr" };
    const ready = content();
    submit(ready, values);
    submit(ready, values);
    assert.equal(requests.length, 1);
    assert.equal(JSON.parse(requests[0].body).expectedSalaryMin, values.expectedSalaryMin);
    assert.equal(JSON.parse(requests[0].body).salaryCurrency, "INR");
    assert.ok(nodes(content()).find(({ props }) => props.type === "submit" && props.disabled && props.children === "Saving…"));
    requests[0].resolve(Response.json({ message: "Sensitive server error" }, { status: 500 }));
    await tick();
    assert.ok(nodes(content()).find(({ props }) => props.role === "alert" && props.children === "Career Tracker is unavailable. Try again."));
    assert.deepEqual(saved, []);
    submit(content(), values);
    requests[1].resolve(Response.json({ application: row }, { status: 201 }));
    await tick();
    assert.deepEqual(saved, [row]);
    assert.equal(parent().props.open, false);
});

test("quick form keeps optional values mounted and preserves hidden applied date and dormant follow-up fields", async (t) => {
    const dialog = hookFrame();
    const form = hookFrame();
    const requests = [];
    t.mock.method(globalThis, "fetch", (path, options) => new Promise((resolve) => requests.push({ path, ...options, resolve })));
    t.mock.method(globalThis, "FormData", function (values) { return { get: (name) => values[name] }; });
    const application = { ...row, status: "INTERESTED", appliedOn: "2028-02-29", updatedAt: "2028-03-01T00:00:00.000Z", nextFollowUpOn: "2028-03-02", followUpNote: "Preserve this" };
    const parent = () => dialog.render(() => ApplicationForm({ application, onSaved() {} }));
    parent().props.onOpenChange(true);
    const content = () => {
        const child = React.Children.toArray(parent().props.children).at(-1);
        return form.render(() => child.type(child.props));
    };
    let tree = content();
    assert.equal(nodes(tree).some(({ props }) => props.label === "Applied date"), false);
    const details = nodes(tree).find(({ type }) => type === "details");
    assert.equal(details.props.open, false);
    assert.ok(nodes(details).find(({ props }) => props.name === "expectedSalaryMin"));
    details.props.onToggle({ currentTarget: { open: true } });
    assert.equal(nodes(content()).find(({ type }) => type === "details").props.open, true);
    details.props.onToggle({ currentTarget: { open: false } });
    tree = content();
    nodes(tree).find(({ type }) => type === "form").props.onSubmit({ preventDefault() {}, currentTarget: { company: "Example", role: "Engineer", expectedSalaryMin: "9999999999999999.99", salaryCurrency: "INR" } });
    const body = JSON.parse(requests[0].body);
    assert.equal(body.appliedOn, "2028-02-29");
    assert.equal(body.nextFollowUpOn, application.nextFollowUpOn);
    assert.equal(body.followUpNote, application.followUpNote);
    assert.equal(body.expectedSalaryMin, "9999999999999999.99");
    assert.equal("status" in body, false);
    requests[0].resolve(Response.json({ message: "Try again" }, { status: 500 }));
    await tick();
});

test("create form defaults to Interested and retains applied date across status toggles", () => {
    const dialog = hookFrame(); const form = hookFrame();
    const parent = () => dialog.render(() => ApplicationForm({ onSaved() {} }));
    parent().props.onOpenChange(true);
    const content = () => { const child = React.Children.toArray(parent().props.children).at(-1); return form.render(() => child.type(child.props)); };
    const status = () => nodes(content()).find(({ props }) => props.label === "Status");
    assert.equal(status().props.value, "INTERESTED");
    status().props.onChange("APPLIED");
    nodes(content()).find(({ props }) => props.label === "Applied date").props.onChange(new Date(2028, 1, 29));
    status().props.onChange("INTERESTED");
    assert.equal(nodes(content()).some(({ props }) => props.label === "Applied date"), false);
    status().props.onChange("SCREENING");
    assert.equal(nodes(content()).find(({ props }) => props.label === "Applied date").props.value.getDate(), 29);
});

test("filters retain URL search and sorting, reset pagination, and remove chips independently", (t) => {
    const previousWindow = globalThis.window;
    globalThis.window = { matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };
    t.after(() => { globalThis.window = previousWindow; });
    const owner = hookFrame();
    const query = "q=engineer&status=APPLIED&location=Pune&sort=company-asc&offset=20";
    state.navigations = [];
    const read = () => owner.render(() => ApplicationFilters({ query }));
    read();
    let tree = read();
    assert.ok(nodes(tree).find(({ props }) => /bottom-0/.test(props.className ?? "")));
    nodes(tree).find(({ props }) => props["aria-label"] === "Remove Status filter").props.onClick();
    let url = new URL(state.navigations.at(-1)[0], "http://localhost");
    assert.equal(url.searchParams.get("q"), "engineer");
    assert.equal(url.searchParams.get("sort"), "company-asc");
    assert.equal(url.searchParams.has("status"), false);
    assert.equal(url.searchParams.has("offset"), false);
    nodes(tree).find(({ props }) => props.children === "Clear All").props.onClick();
    assert.equal(state.navigations.at(-1)[0], "/career/applications?sort=company-asc");
    t.mock.method(globalThis, "FormData", function (values) { return { get: (name) => values[name] }; });
    nodes(tree).find(({ props }) => props.label === "Status").props.onChange("OFFER");
    tree = read();
    nodes(tree).find(({ props }) => props["aria-label"] === "Filter applications").props.onSubmit({ preventDefault() {}, currentTarget: { location: "Mumbai", workMode: "Remote" } });
    url = new URL(state.navigations.at(-1)[0], "http://localhost");
    assert.equal(url.searchParams.get("status"), "OFFER");
    assert.equal(url.searchParams.get("q"), "engineer");
    assert.equal(url.searchParams.get("location"), "Mumbai");
    assert.equal(url.searchParams.get("workMode"), "Remote");
    assert.equal(url.searchParams.get("sort"), "company-asc");
    owner.unmount();
});

test("No response is selectable on the quick form and requires confirmation in the status dialog", async (t) => {
    const requests = [];
    t.mock.method(globalThis, "fetch", (path, options) => new Promise((resolve) => requests.push({ path, ...options, resolve })));
    t.mock.method(globalThis, "FormData", function (values) { return { get: (name) => values[name] }; });
    const dialog = hookFrame(); const form = hookFrame();
    const parent = () => dialog.render(() => ApplicationForm({ onSaved() {} }));
    parent().props.onOpenChange(true);
    const content = () => { const child = React.Children.toArray(parent().props.children).at(-1); return form.render(() => child.type(child.props)); };
    const selector = nodes(content()).find(({ props }) => props.label === "Status");
    assert.ok(selector.props.options.some(({ value, label }) => value === "NO_RESPONSE" && label === "No response"));
    selector.props.onChange("NO_RESPONSE");
    assert.ok(nodes(content()).find(({ props }) => props.label === "Applied date"));
    nodes(content()).find(({ type }) => type === "form").props.onSubmit({ preventDefault() {}, currentTarget: { company: "Fixture", role: "Engineer" } });
    assert.equal(JSON.parse(requests[0].body).status, "NO_RESPONSE");
    requests[0].resolve(Response.json({ application: row })); await tick();

    const statusDialog = hookFrame(); const statusForm = hookFrame();
    const statusParent = () => statusDialog.render(() => ApplicationStatusDialog({ application: { ...row, status: "NO_RESPONSE", statusVersion: 7 }, onChanged() {} }));
    statusParent().props.onOpenChange(true);
    const statusContent = () => { const child = React.Children.toArray(statusParent().props.children).at(-1); return statusForm.render(() => child.type(child.props)); };
    nodes(statusContent()).find(({ props }) => props.label === "New status").props.onChange("APPLIED");
    const submit = () => nodes(statusContent()).find(({ type }) => type === "form").props.onSubmit({ preventDefault() {} });
    submit(); assert.equal(requests.length, 1);
    assert.ok(nodes(statusContent()).find(({ props }) => props.role === "alert"));
    nodes(statusContent()).find(({ props }) => props.type === "checkbox").props.onChange({ target: { checked: true } });
    submit();
    assert.deepEqual(JSON.parse(requests[1].body), { status: "APPLIED", expectedStatusVersion: 7, confirmReopen: true });
    requests[1].resolve(Response.json({ application: row })); await tick();
});
