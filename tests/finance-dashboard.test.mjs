import "./helpers/register-typescript.mjs";
import { dashboardWidgetStub } from "./helpers/dashboard-widget-stub.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Render actual dashboard/chart components with a mocked shared store and UI primitives.
// This verifies data/empty/error presentation, not browser layout or a live database.
const key = "lifeos.finance-dashboard-test";
const boundary = {};
globalThis[Symbol.for(key)] = boundary;
const ref = `globalThis[Symbol.for(${JSON.stringify(key)})]`;
const root = new URL("../src/", import.meta.url);
const stubs = {
    "@/features/dashboard/components/quick-add": "export function FinanceQuickAdd(){return null;}",
    "@/features/dashboard/components/dashboard-history": dashboardWidgetStub(`${ref}.state`),
    "../../store/finance-store": `export function useFinance() { return ${ref}.state; } export const financeActions = {};`,
    "./finance-manager": "export function FinanceManager(){return null;}",
    "./manage-finances-dialog": "export function ManageFinancesDialog(){return null;}",
    "./net-worth-breakdown-dialog": "export function NetWorthBreakdownDialog(){return null;}",
    "@/lib/notifications": "export const notify = {};",
    "./dashboard-history": dashboardWidgetStub(`${ref}.state`),
    "@/features/finance/store/finance-store": `export function useFinance() { return ${ref}.state; } export const financeActions = {};`,
    "@/lib/auth-client": `export const authClient = {
        useSession() { return { data: { user: { id: 'finance-render-user' } }, isPending: false }; }
    };`,
    "@/features/health/store/health-store": `
        export function useHealthHydration() {}
        export function useHealthStore() {
            return { logs: [], targets: null, ready: true, activeUserId: 'finance-render-user', loadError: null };
        }
    `,
    "next/link": `import React from 'react'; export default function Link({children, href}) {
        return React.createElement('a', {href}, children);
    }`,
    "@/components/ui": `import React from 'react';
        export {DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem} from ${JSON.stringify(new URL("components/ui/dropdown-menu/dropdown-menu.tsx", root).href)};
        export { default as Select } from ${JSON.stringify(new URL("components/ui/select/select.tsx", root).href)};
        export function DeleteModal(){return null;}
        export function Card({children}) { return React.createElement('div', null, children); }
        export function Button({children, onClick}) { return React.createElement('button', {onClick}, children); }
        export function InfoTooltip({children}) { return React.createElement("span", {className: "sr-only"}, children); }
        export function Stat({label, labelInfo, value, description, footer, action}) {
            return React.createElement('div', null, label, labelInfo, value, description, footer, action);
        }
        export function Skeleton() { return React.createElement('span', null, 'Loading'); }
        export function SkeletonRegion({children, label}) { return React.createElement('div', null, label, children); }
        export const ChartSkeleton = Skeleton; export const ListSkeleton = Skeleton; export const StatCardsSkeleton = Skeleton;
        export function LoadError({message}) { return React.createElement('div', null, message, ' Retry'); }
    `,
};
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === "react" && context.parentURL?.startsWith("data:")) {
            return nextResolve(specifier, { ...context, parentURL: import.meta.url });
        }
        if (stubs[specifier]) {
            return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true };
        }
        if (specifier.startsWith("@/")) {
            const file = new URL(specifier.slice(2), root);
            for (const extension of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
                const url = file.href + extension;
                if (existsSync(new URL(url))) return nextResolve(url, context);
            }
        }
        if (specifier.startsWith(".") && context.parentURL?.startsWith(root.href)) {
            const file = new URL(specifier, context.parentURL);
            for (const extension of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
                if (existsSync(new URL(file.href + extension))) {
                    return nextResolve(file.href + extension, context);
                }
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
const { FinanceOverview } = await import("../src/features/finance/components/overview/finance-overview.tsx");
const { OverviewStats } = await import("../src/features/dashboard/components/overview-stats.tsx");
const { SpendingOverview } = await import("../src/features/dashboard/components/spending-overview.tsx");
const { FinanceCharts } = await import("../src/features/finance/components/overview/finance-charts.tsx");
const { formatCurrency } = await import("../src/lib/utils/currency.ts");
const { formatDateValue } = await import("../src/lib/utils/date.ts");
const empty = () => ({ accounts: [], investments: [], liabilities: [], transactions: [], positionHistory: [] });
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
function state(overrides = {}) {
    boundary.state = {
        data: empty(), ready: true, loadError: "", refreshError: "", refreshing: false,
        retry() { }, ...overrides,
    };
}

test("dashboard financial widgets render shared recorded totals, not the old mock amounts", () => {
    state();
    const date = formatDateValue(new Date());
    boundary.state.data.transactions = [
        { type: "income", amount: 1000, date },
        { type: "expense", amount: 75, date, category: "Food" },
        { type: "transfer", amount: 500, date },
        { type: "investment_purchase", amount: 200, date },
    ];
    const stats = render(OverviewStats);
    assert.ok(stats.includes(formatCurrency(75)));
    assert.ok(stats.includes(formatCurrency(925)));
    assert.doesNotMatch(stats, /16,240|18,500|8\.4%|12\.2%/);
    const spending = render(SpendingOverview);
    assert.ok(spending.includes(formatCurrency(75)));
    assert.match(spending, /Food/);
    assert.doesNotMatch(spending, /16,240|8\.4%|4,200|3,940/);
});

test("empty Finance widgets show real zero totals and no expense categories", () => {
    state();
    assert.ok(render(OverviewStats).includes(formatCurrency(0)));
    assert.match(render(SpendingOverview), /No expenses recorded this month yet/);
});

test("dashboard keeps loading, initial failure, and recoverable background error states distinct", () => {
    state({ ready: false });
    assert.match(render(OverviewStats), /Loading financial statistics/);
    assert.match(render(SpendingOverview), /Loading/);
    state({ ready: false, loadError: "Cannot load Finance" });
    assert.match(render(OverviewStats), /Cannot load Finance.*Retry/);
    assert.match(render(SpendingOverview), /Unable to load your spending.*Retry/);
    state({ refreshError: "Saved records retained" });
    assert.match(render(SpendingOverview), /Saved records retained.*Retry refresh/);
    assert.ok(render(OverviewStats).includes(formatCurrency(0)));
});

test("empty chart history renders honest empty states instead of chart samples", () => {
    state();
    const markup = render(FinanceCharts, {
        data: [{ month: "Oct", income: 0, expenses: 0, netWorth: null }],
    });
    assert.match(markup, /No financial position history yet/);
    assert.match(markup, /No income or expenses recorded in this period/);
    assert.doesNotMatch(markup, /illustrative|sample/i);
});

test("the dashboard no longer ships the fabricated shared data source", () => {
    assert.equal(existsSync(new URL("../src/features/dashboard/data/mock-data.ts", import.meta.url)), false);
});


test("recent transactions show semantic violet category badges while preserving missing-category and untracked details", () => {
    state();
    boundary.state.data.transactions = [
        {id:'one',type:'expense',description:'Fixture laundry',amount:100,date:'2026-11-25',recordedAt:'2026-11-25T12:00:00Z',category:'Laundry',isUntracked:true},
        {id:'two',type:'income',description:'Fixture income',amount:500,date:'2026-11-25',recordedAt:'2026-11-25T11:00:00Z'},
        {id:'three',type:'expense',description:'Fixture custom',amount:25,date:'2026-11-25',recordedAt:'2026-11-25T10:00:00Z',category:'New category'},
        {id:'four',type:'expense',description:'Fixture blank',amount:5,date:'2026-11-25',recordedAt:'2026-11-25T09:00:00Z',category:'   '},
    ];
    const html = render(FinanceOverview);
    const recent = html.slice(html.indexOf('Recent transactions'));
    assert.match(recent,/lucide-washing-machine/);
    assert.match(recent,/lucide-tag/);
    assert.equal((recent.match(/bg-primary-subtle text-primary/g)||[]).length,2);
    assert.match(recent,/Expense|expense/);
    assert.match(recent,/Untracked/);
    assert.match(recent,/25 Nov 2026/);
    assert.match(recent,/Fixture income/);
    assert.match(recent,/Fixture blank/);
    assert.ok(recent.includes(formatCurrency(100)));
    assert.ok(recent.includes(formatCurrency(500)));
});

test("Finance Overview consolidates entry actions and keeps contextual Finance navigation", () => {
    state();
    const html = render(FinanceOverview);
    assert.match(html, /Add Expense/);
    assert.match(html, /More actions/);
    assert.doesNotMatch(html, /Record income or transfer/);
    assert.match(html, /href="\/finance\/monthly-breakdown"/);
    assert.match(html, /href="\/finance\/expenses"/);
    assert.match(html, /Manage finances/);
});

test('Monthly Overview replaces Savings Rate with a single Food & Groceries total and calendar-day average',()=>{
 state();const today=formatDateValue(new Date());
 boundary.state.data.transactions=[{type:'expense',amount:100,date:today,category:'Food'},{type:'expense',amount:50,date:today,category:' grocery '},{type:'expense',amount:999,date:today,category:'Rent'},{type:'income',amount:1000,date:today,category:'Food'}].map((item,index)=>({id:String(index),recordedAt:today+'T12:00:00Z',description:'Fixture',...item}));
 const html=render(FinanceOverview);
 assert.equal((html.match(/Food &amp; Groceries/g)||[]).length,1);
 assert.ok(html.includes(formatCurrency(150)));
 assert.ok(html.includes(formatCurrency(150/Number(today.slice(8,10)),2)+'/day avg.'));
 assert.doesNotMatch(html,/savings rate/i);
});

const { FinanceComparison } = await import("../src/features/finance/components/overview/finance-comparison.tsx");
const visibleSummary = html => html.replace(/<span class="sr-only">.*?<\/span>/gs, "");
test("compact comparison retains amounts, percentages, direction, tone and accessible period", () => {
 for(const [direction,tone,icon,colour] of [["up","positive","arrow-up-right","text-success-foreground"],["down","negative","arrow-down-right","text-danger"],["up","neutral","arrow-up-right","text-text-muted"]]) {
  const comparison={available:true,change:8389,absoluteChange:8389,percentage:8.8,direction,tone};
  const html=render(FinanceComparison,{comparison,period:"since last month",compact:true,recordedValue:true});
  const visible=visibleSummary(html);
  assert.ok(visible.includes(formatCurrency(8389)));assert.match(visible,/8\.8%/);
  assert.ok(visible.includes('lucide-'+icon));assert.ok(visible.includes(colour));
  assert.doesNotMatch(visible,/since last month|in recorded value/);assert.match(html,/in recorded value since last month/);
  assert.match(html,/whitespace-nowrap/);
  assert.match(render(FinanceComparison,{comparison,period:"since last month"}),/since last month/);
 }
 assert.match(visibleSummary(render(FinanceComparison,{comparison:{available:true,direction:"unchanged"},period:"since last month",compact:true})),/No change<\/p>/);
 assert.match(render(FinanceComparison,{comparison:{available:false,reason:"Tracking started this month"},period:"since last month",compact:true}),/Tracking started this month/);
});
test("summary explanations are accessible while metadata and comparisons stay compact",()=>{
 state();boundary.state.data.accounts=[{id:'one',balance:100},{id:'two',balance:20}];
 const html=render(FinanceOverview),visible=visibleSummary(html);
 assert.match(visible,/2 bank accounts/);
 assert.match(visible,/Assets \u2212 liabilities/);
 const financeSource=readFileSync(new URL("features/finance/components/overview/finance-overview.tsx",root),"utf8");
 assert.match(financeSource,/flex min-w-0 flex-wrap items-start justify-between gap-3 sm:gap-4/);
 assert.match(financeSource,/min-w-0 flex-1 basis-48/);
 assert.match(financeSource,/w-fit shrink-0 whitespace-nowrap text-right/);
 assert.doesNotMatch(financeSource,/max-w-24/);
 assert.doesNotMatch(visible,/Across |Bank balance \+ investments|Income and ordinary spending through today|since last month|vs previous period/);
 assert.match(html,/Bank balance \+ investments \u2212 outstanding debt/);
 assert.match(html,/Net cash flow includes Untracked expenses; it measures reported activity, not account movements/);
 assert.match(html,/same elapsed days of the previous month/);
 for(const label of ['View accounts','View investments','View liabilities','View breakdown'])assert.ok(visible.includes(label));
 assert.doesNotMatch(visibleSummary(render(OverviewStats)),/vs previous period/);
});
