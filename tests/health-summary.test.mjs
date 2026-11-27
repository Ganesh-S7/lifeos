import './helpers/register-typescript.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const source = new URL('../src/features/health/components/health-summary.tsx', import.meta.url);
registerHooks({
    resolve(specifier, context, next) {
        if (context.parentURL === source.href && specifier === '@/components/ui') {
            return { url: 'data:text/javascript,export function Stat(){}', shortCircuit: true };
        }
        if (specifier === '@/lib/utils/date') return next(new URL('../src/lib/utils/date.ts', import.meta.url).href, context);
        return next(specifier, context);
    },
    load(url, context, next) {
        if (url === source.href) return { format: 'module', shortCircuit: true,
            source: ts.transpileModule(readFileSync(source, 'utf8'), {
                compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
            }).outputText };
        return next(url, context);
    },
});
const { HealthSummary } = await import(source.href);
function nodes(tree) {
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    return React.isValidElement(tree) ? [tree, ...nodes(tree.props.children)] : [];
}

test('weight metadata uses the actual goal and compact calendar date while preserving full accessible values', () => {
    for (const [date, expected] of [['2026-10-28', "28 Oct &#x27;26"], ['2027-01-01', "1 Jan &#x27;27"], ['2024-02-29', "29 Feb &#x27;24"]]) {
        const tree = HealthSummary({ latestWeight: { date, weightKg: 64.7 }, targets: { weightGoalKg: 67 }, latestSleep: undefined, todayLog: undefined });
        const card = nodes(tree).find(node => node.props.label === 'Weight');
        assert.equal(card.props.value, '64.7 kg');
        const html = renderToStaticMarkup(card.props.description);
        assert.match(html, /Goal 67 kg/);
        assert.ok(html.includes(expected));
        assert.match(html, /sr-only">Goal: 67 kg · Recorded/);
        assert.ok(html.includes(date.slice(0, 4)));
        assert.match(html, /flex flex-wrap/);
        assert.doesNotMatch(html, /truncate|overflow-hidden|text-ellipsis/);
    }
});

test('weight metadata handles missing goals and records without fabricated values', () => {
    for (const [latestWeight, targets, expected] of [
        [undefined, null, 'No weight recorded yet'],
        [undefined, { weightGoalKg: 67 }, 'Goal 67 kg'],
        [{ date: '2026-10-28', weightKg: 64.7 }, null, "28 Oct &#x27;26"],
    ]) {
        const card = nodes(HealthSummary({ latestWeight, targets })).find(node => node.props.label === 'Weight');
        assert.ok(renderToStaticMarkup(card.props.description).includes(expected));
    }
});
