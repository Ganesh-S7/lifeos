import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import React from "react";
import ts from "typescript";

// Exercise selection handlers on the real component, without claiming browser layout coverage.
const target = new URL("../src/components/ui/chart-switcher.tsx", import.meta.url).href;
const reactUrl = import.meta.resolve("react");
const key = "lifeos.mobile-chart-selection";
const state = { selected: undefined };
globalThis[Symbol.for(key)] = state;
const ref = `globalThis[Symbol.for(${JSON.stringify(key)})]`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === target && specifier === "react") {
      return {
        url: `data:text/javascript,${encodeURIComponent(`
          export { createContext } from ${JSON.stringify(reactUrl)};
          export function useState(initial) {
            ${ref}.selected ??= initial;
            return [${ref}.selected, (value) => { ${ref}.selected = value; }];
          }
          export function useId() { return 'chart-selector'; }
          export function useContext() { return ${ref}.selected ?? null; }
        `)}`,
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/utils/cn") {
      return nextResolve(new URL("../src/lib/utils/cn.ts", import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === target) {
      return {
        format: "module",
        source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
        }).outputText,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});
const { ChartPanel, ChartSwitcher } = await import(target);
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return React.isValidElement(tree) ? [tree, ...nodes(tree.props.children)] : [];
}

test("phone chart selectors switch one panel without replacing data or desktop panels", () => {
  const options = [
    { value: "cash-flow", label: "Cash flow" },
    { value: "weight", label: "Weight" },
    { value: "spending", label: "Spending" },
  ];
  const charts = options.map(({ value }) => React.createElement("div", { key: value }, value));
  const render = () => ChartSwitcher({ label: "Your trends", options, children: charts });
  let tree = render();
  const selector = nodes(tree).find((node) => node.props.role === "group");
  assert.equal(selector.props["aria-labelledby"], "chart-selector");
  assert.match(nodes(tree).find((node) => node.type === "div").props.className, /md:hidden/);

  for (const option of options) {
    nodes(tree).find((node) => node.type === "button" && node.props.children === option.label).props.onClick();
    tree = render();
    const buttons = nodes(tree).filter((node) => node.type === "button");
    assert.equal(buttons.filter((button) => button.props["aria-pressed"]).length, 1);
    assert.equal(buttons.find((button) => button.props["aria-pressed"]).props.children, option.label);
    for (const [index, item] of options.entries()) {
      const panel = ChartPanel({ value: item.value, children: charts[index] });
      assert.equal(panel.props.children, charts[index]);
      assert.match(panel.props.className, /md:contents/);
      assert.equal(panel.props.className.split(" ").includes("hidden"), item.value !== option.value);
      const stable = ChartPanel({ value: item.value, children: charts[index], reserveSpace: true });
      assert.equal(stable.props.children, charts[index]);
      assert.match(stable.props.className, /col-start-1 row-start-1 md:visible/);
      assert.equal(stable.props.className.split(" ").includes("invisible"), item.value !== option.value);
      assert.equal(stable.props.className.split(" ").includes("hidden"), false);
    }
  }
});

test("phone metric grids and progress use two columns while desktop charts retain their layouts", () => {
  const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  for (const path of [
    "features/dashboard/components/overview-stats.tsx",
    "features/finance/components/overview/finance-overview.tsx",
    "features/health/components/health-summary.tsx",
  ]) {
    assert.match(read(path), /grid grid-cols-2/);
    assert.match(read(path), /compactMobile/);
    assert.match(read(path), /xl:grid-cols-4/);
  }
  assert.match(read("features/health/components/health-progress.tsx"), /grid grid-cols-2/);
  const logs = read("features/health/components/recent-health-logs.tsx");
  assert.match(logs, /<details/);
  assert.match(logs, /summary\.map/);
  assert.match(logs, /onEdit\(log\)/);
  assert.match(logs, /onDelete\(log\)/);
  assert.match(read("features/dashboard/components/overview-analysis.tsx"), /xl:grid-cols-2/);
});

test("the dashboard stacks its sections in reading order and stretches the desktop pairs to the tallest card", () => {
  const page = readFileSync(new URL("../src/app/(dashboard)/dashboard/page.tsx", import.meta.url), "utf8");
  assert.deepEqual([...page.matchAll(/<(\w+) \/>/g)].map(([, name]) => name), [
    "OverviewStats", "HealthOverview", "DashboardAnalytics",
    "OpenGoalsPreview", "CareerSnapshot", "RecentActivity",
  ]);
  // Analytics now owns the spending/habits pair and the trend cards. Check the
  // same ordering, proportions and stretch contract across that boundary.
  const analytics = readFileSync(new URL("../src/features/dashboard/components/dashboard-analytics.tsx", import.meta.url), "utf8");
  const syntax = ts.createSourceFile("dashboard-analytics.tsx", analytics, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const arrays = new Map();
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
      arrays.set(node.name.text, node.initializer.elements);
    }
    ts.forEachChild(node, visit);
  }
  visit(syntax);
  assert.deepEqual(arrays.get("charts").map(node => node.tagName.getText(syntax)), [
    "SpendingOverview", "IncomeExpensesChart", "WeightTrendChart",
  ]);
  assert.deepEqual(arrays.get("placement").map(node => node.text.split(/\s+/)), [
    ["md:order-1", "@min-[800px]:self-stretch", "@min-[800px]:col-span-13"],
    ["md:order-3", "@min-[800px]:col-span-20", "xl:@min-[800px]:col-span-10"],
    ["md:order-4", "@min-[800px]:col-span-20", "xl:@min-[800px]:col-span-10"],
  ]);
  assert.match(analytics, /grid min-w-0 grid-cols-1[^"\n]*@min-\[800px\]:grid-cols-20/);
  assert.match(analytics, /md:block \$\{placement\[index\]\}/);
  assert.match(analytics, /md:order-2 @min-\[800px\]:self-stretch @min-\[800px\]:col-span-7"><TodayHabitsPreview \/>/);
  assert.doesNotMatch(analytics, /items-start/);
  assert.match(page, /items-stretch[^"\n]*@min-\[640px\]:grid-cols-\[minmax\(0,11fr\)_minmax\(0,9fr\)\]/);
});
