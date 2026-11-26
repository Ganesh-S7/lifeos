import './helpers/register-typescript.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from 'lucide-react';
import ts from 'typescript';
const root = new URL('../src/', import.meta.url);
registerHooks({
    resolve(specifier, context, next) {
        if (specifier === '@/components/ui')
            return { url: 'data:text/javascript,' + encodeURIComponent(['badge', 'card', 'icon-button', 'dropdown-menu/dropdown-menu'].map(n => `export * from ${JSON.stringify(new URL('components/ui/' + n + '.tsx', root).href)};`).join('\n')), shortCircuit: true };
        const file = specifier.startsWith('@/') ? new URL(specifier.slice(2), root) : specifier.startsWith('.') && context.parentURL?.startsWith(root.href) ? new URL(specifier, context.parentURL) : null;
        if (file)
            for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx'])
                if (existsSync(new URL(file.href + ext)))
                    return next(file.href + ext, context);
        return next(specifier, context);
    },
    load(url, context, next) { if (url.startsWith(root.href) && url.endsWith('.tsx'))
        return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), { fileName: new URL(url).pathname, compilerOptions: { jsx: 4, module: 99 } }).outputText }; return next(url, context); }
});
const { CategoryIcon, resolveCategoryIcon } = await import('../src/features/finance/components/category-icon.tsx');
const { CategoryBadge } = await import("../src/features/finance/components/category-badge.tsx");
const { ExpensesTable } = await import('../src/features/finance/components/expenses/expenses-table.tsx');
const { MonthlyTable } = await import('../src/features/finance/monthly/components/monthly-table.tsx');
const expected = { Rent: 'House', Groceries: 'ShoppingBasket', Food: 'Utensils', Traveling: 'Plane', Taxi: 'CarFront', Bills: 'Receipt', Purchase: 'ShoppingCart', Laundry: 'WashingMachine', Fuel: 'Fuel', Other: 'Tag', Bike: 'Bike', EMI: 'CalendarClock', GYM: 'Dumbbell', SUP: 'Pill', Invest: 'TrendingUp', Health: 'HeartPulse', Transport: 'Bus', Miscellaneous: 'Layers', Grooming: 'Scissors', 'Bike services': 'Wrench' };
for (const [name, icon] of Object.entries(expected))
    test(`${name} resolves to ${icon}`, () => assert.equal(resolveCategoryIcon(name), icons[icon]));
test('case, Unicode and whitespace normalize without altering labels', () => { assert.equal(resolveCategoryIcon('  bIkE   SERVICES '), icons.Wrench); assert.equal(resolveCategoryIcon('ＧＹＭ'), icons.Dumbbell); });
test('aliases share canonical icons', () => { for (const [alias, name] of [['Grocery', 'Groceries'], ['Travel', 'Traveling'], ['Travelling', 'Traveling'], ['Supplements', 'SUP'], ['Investment', 'Invest'], ['Bike service', 'Bike services']])
    assert.equal(resolveCategoryIcon(alias), resolveCategoryIcon(name)); });
test('unknown, empty, long and prototype-like names safely fall back', () => { for (const name of ['', 'New custom category '.repeat(8), 'constructor', '__proto__'])
    assert.equal(resolveCategoryIcon(name), icons.Tag); });
test('decorative icons inherit foreground in both themes and accept size overrides', () => { for (const theme of ['light', 'dark']) {
    const html = renderToStaticMarkup(React.createElement('div', { className: theme }, React.createElement(CategoryIcon, { category: 'Food', className: 'size-4' })));
    assert.match(html, /aria-hidden="true"/);
    assert.match(html, /focusable="false"/);
    assert.match(html, /stroke="currentColor"/);
    assert.match(html, /size-4/);
    assert.doesNotMatch(html, /size-3\.5|fill="#[a-f0-9]+"/);
} });
test('desktop and mobile expense badges use the same violet treatment and retain labels', () => { const expenses = ['Food', 'Transport', 'Bills', 'Health', 'Rent', 'A very long new category name'].map((category, i) => ({ id: String(i), category, merchant: 'Synthetic merchant', account: 'Fixture account', date: '2026-11-01', amount: 10 })); const html = renderToStaticMarkup(React.createElement(ExpensesTable, { expenses, onEdit() { }, onDelete() { } })); for (const name of expenses.map(e => e.category))
    assert.equal(html.split(name).length - 1, 2); assert.equal((html.match(/bg-primary-subtle text-primary/g) || []).length, 12); assert.doesNotMatch(html, /bg-success-subtle|bg-info-subtle|bg-warning-subtle/); assert.equal((html.match(/focusable="false"/g) || []).length, 12); assert.match(html, /max-w-full gap-1.5/); assert.match(html, /wrap-anywhere/); });
test('monthly headers decorate every category but never structural columns; scrolling and sticky styles remain', () => { const data = { snapshots: [], plan: { targets: Object.keys(expected).map(name => ({ name, amount: 1 })), referenceIncome: 100, updatedAt: '2026-11-01' } }; const html = renderToStaticMarkup(React.createElement(MonthlyTable, { data, rows: [] })); const heads = [...html.matchAll(/<th[^>]*scope="col"[^>]*>(.*?)<\/th>/g)].map(m => m[1]); assert.equal(heads.filter(h => h.includes('<svg')).length, 20); for (const name of ['Month', 'TOTAL', 'INCOME', 'Remaining'])
    assert.equal(heads.find(h => h === name), name); assert.match(html, /max-h-\[70vh\] overflow-auto/); assert.match(html, /sticky top-0/); assert.match(html, /left-0 z-30/); assert.match(html, /whitespace-nowrap/); });


test('all categories and fallbacks share theme-aware violet badge tokens and soft borders', () => {
    for (const theme of ['light', 'dark']) {
        for (const category of [...Object.keys(expected), 'Unknown category']) {
            const html = renderToStaticMarkup(React.createElement('div', {className: theme}, React.createElement(CategoryBadge, {category})));
            assert.match(html, /bg-primary-subtle text-primary/);
            assert.match(html, /border-primary\/20!/);
            assert.match(html, /px-2 py-0.5/);
            assert.doesNotMatch(html, /bg-success|bg-warning|bg-info/);
            assert.match(html, /stroke="currentColor"/);
        }
    }
});
