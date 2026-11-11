import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = new URL("../src/", import.meta.url);
const boundary = {};
globalThis[Symbol.for("lifeos.landing-tests")] = boundary;
const ref = 'globalThis[Symbol.for("lifeos.landing-tests")]';
const react = JSON.stringify(import.meta.resolve("react"));
const stubs = {
    "next/headers": `export async function headers(){return ${ref}.headers;}`,
    "next/navigation": `export function redirect(path){throw Object.assign(new Error('Redirect'), {destination:path});}`,
    "@/lib/auth": `export const auth={api:{async getSession(input){${ref}.calls.push(input); return ${ref}.session;}}};`,
    "next/link": `import React from ${react}; export default (props)=>React.createElement('a',props);`,
    "@/components/theme/theme-toggle": `import React from ${react}; export const ThemeToggle=()=>React.createElement('button',{'aria-label':'Switch theme'});`,
    "./landing-menu": `export const LandingMenu=()=>null;`,
    "@/components/layout/app-shell": `export const AppShell=({children})=>children;`,
};
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (stubs[specifier]) return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true };
        const file = specifier.startsWith("@/") ? new URL(specifier.slice(2), root)
            : specifier.startsWith(".") && context.parentURL?.startsWith(root.href) ? new URL(specifier, context.parentURL) : null;
        if (file && !specifier.endsWith(".css")) for (const extension of [".ts", ".tsx"]) {
            if (existsSync(new URL(file.href + extension))) return nextResolve(file.href + extension, context);
        }
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: "export default new Proxy({}, {get:(_,key)=>String(key)});" };
        if (url.startsWith(root.href) && /\.tsx?$/.test(url)) return {
            format: "module", shortCircuit: true,
            source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
                compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText,
        };
        return nextLoad(url, context);
    },
});
const { default: HomePage, dynamic, metadata } = await import("../src/app/page.tsx");
const { default: DashboardLayout } = await import("../src/app/(dashboard)/layout.tsx");
const renderHome = async () => renderToStaticMarkup(await HomePage());

beforeEach(() => {
    boundary.session = null;
    boundary.headers = new Headers({ cookie: "fixture=visitor" });
    boundary.calls = [];
});

test("signed-out root renders the complete public landing page with synthetic demonstration data", async () => {
    const html = await renderHome();
    assert.match(html, /Your life,<br\/>in <span[^>]*>one place\./);
    for (const title of ["Finance", "Health", "Career", "Goals", "Habits"]) assert.match(html, new RegExp(`<h3[^>]*>${title}</h3>`));
    for (const title of ["Spending overview", "Today’s Habits", "Monthly income, expenses &amp; savings", "Weight trend", "Open Goals", "Career snapshot", "Recent Activity"]) assert.ok(html.includes(title), title);
    assert.match(html, /Make space for what matters\./);
    assert.match(html, /Illustrative workspace · Sample data/);
    assert.ok(html.includes(`© ${new Date().getFullYear()} LifeOS`));
    assert.equal(boundary.calls.length, 1);
    assert.equal(boundary.calls[0].headers, boundary.headers);
});

test("landing CTAs use existing login/signup routes and anchors have real destinations", async () => {
    const html = await renderHome();
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);
    assert.ok(hrefs.filter(href => href === "/signup").length >= 4);
    assert.ok(hrefs.includes("/login"));
    for (const href of hrefs) {
        assert.ok(["/", "/login", "/signup"].includes(href) || href.startsWith("#"), href);
        if (href.startsWith("#")) assert.ok(html.includes(`id="${href.slice(1)}"`), href);
    }
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.match(html, /Skip to content/);
    assert.doesNotMatch(html, /password recovery|email verification|bank integration/i);
});

test("authenticated root redirects to dashboard using the current request session", async () => {
    boundary.session = { user: { id: "synthetic-owner" } };
    await assert.rejects(HomePage(), { destination: "/dashboard" });
    assert.equal(boundary.calls.length, 1);
    assert.equal(boundary.calls[0].headers, boundary.headers);
});

test("session-dependent root is dynamic and does not reuse results across visitors", async () => {
    assert.equal(dynamic, "force-dynamic");
    await renderHome();
    boundary.headers = new Headers({ cookie: "fixture=member" });
    boundary.session = { user: { id: "member" } };
    await assert.rejects(HomePage(), { destination: "/dashboard" });
    boundary.session = null;
    assert.match(await renderHome(), /Your life,/);
    assert.equal(boundary.calls.length, 3);
});

test("existing protected layout still rejects signed-out visitors and accepts authenticated children", async () => {
    await assert.rejects(DashboardLayout({ children: "Private workspace" }), { destination: "/login" });
    boundary.session = { user: { id: "synthetic-owner" } };
    assert.equal(renderToStaticMarkup(await DashboardLayout({ children: "Private workspace" })), "Private workspace");
});

test("root has scoped search/social metadata and a valid branded 1200×630 PNG without an invented domain", () => {
    assert.equal(metadata.title, "LifeOS — Your life, in one place.");
    assert.equal(metadata.robots.index, true);
    assert.equal(metadata.twitter.card, "summary_large_image");
    assert.equal(metadata.openGraph.images[0].url, "/landing/lifeos-og.png");
    assert.equal(metadata.alternates, undefined);
    const png = readFileSync(new URL("../public/landing/lifeos-og.png", import.meta.url));
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
});
