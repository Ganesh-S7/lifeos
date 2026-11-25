import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const react = JSON.stringify(import.meta.resolve("react"));
const source = new URL("../src/features/dashboard/components/dashboard-analytics.tsx", import.meta.url);
const stubs = {
    "./dashboard-previews": `import React from ${react}; export const TodayHabitsPreview=()=>React.createElement('div',{'data-widget':'habits'});`,
    "./overview-analysis": `import React from ${react};
        export const IncomeExpensesChart=()=>React.createElement('div',{'data-widget':'income'});
        export const WeightTrendChart=()=>React.createElement('div',{'data-widget':'weight'});`,
    "./spending-overview": `import React from ${react}; export const SpendingOverview=()=>React.createElement('div',{'data-widget':'spending'});`,
};
const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
        if (context.parentURL === source.href && stubs[specifier]) {
            return { url: "data:text/javascript," + encodeURIComponent(stubs[specifier]), shortCircuit: true };
        }
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        if (url === source.href) return { format: "module", shortCircuit: true,
            source: ts.transpileModule(readFileSync(source, "utf8"), {
                fileName: source.pathname, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
            }).outputText };
        return nextLoad(url, context);
    },
});
const { DashboardAnalytics } = await import(source.href);

test("mobile analytics defaults to Spending with labelled tabs and one instance of each widget", () => {
    const html = renderToStaticMarkup(React.createElement(DashboardAnalytics));
    assert.match(html, /role="tablist" aria-label="Dashboard analytics"/);
    assert.equal((html.match(/role="tab"/g) ?? []).length, 3);
    assert.equal((html.match(/role="tabpanel"/g) ?? []).length, 3);
    assert.match(html, /aria-selected="true"[^>]*>Spending/);
    assert.match(html, /aria-selected="false"[^>]*>Income &amp; Expenses/);
    assert.match(html, /aria-selected="false"[^>]*>Weight/);
    for (const widget of ["spending", "income", "weight", "habits"]) {
        assert.equal((html.match(new RegExp(`data-widget="${widget}"`, "g")) ?? []).length, 1);
    }
    const controls = [...html.matchAll(/aria-controls="([^"]+)"/g)].map(match => match[1]);
    for (const control of controls) assert.ok(html.includes(`id="${control}"`));
    assert.match(html, /md:contents/);
    assert.match(html, /md:order-2/);
    assert.match(html, /md:order-2 @min-\[800px\]:self-stretch/);
    assert.doesNotMatch(html, /\[&gt;div\]:h-full/);
    hooks.deregister();
});
