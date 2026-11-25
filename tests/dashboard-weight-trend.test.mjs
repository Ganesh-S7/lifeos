import './helpers/register-typescript.mjs';
import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { registerHooks } from 'node:module';
import { Decimal } from '@prisma/client/runtime/client';
import { financeTrendRanges, financeTrendStart } from '../src/features/dashboard/types/finance-trend.ts';

const boundary = { session: null, calls: [], fail: false };
const key = Symbol.for('lifeos.weight-range-test');
globalThis[key] = boundary;
const ref = 'globalThis[Symbol.for("lifeos.weight-range-test")]';
const day = value => new Date(value + 'T00:00:00Z');
const fixture = (date, value, userId = 'owner') => ({ userId, date: day(date), weightKg: new Decimal(value) });
const rows = [fixture('2021-01-01', 75.25), fixture('2023-11-01', 73), fixture('2024-11-01', 72.75),
    fixture('2025-11-01', 72), fixture('2026-06-01', 71.5), fixture('2026-09-01', 70.25),
    fixture('2026-11-24', 69.75), fixture('2026-11-25', 69.5), fixture('2026-11-26', 99),
    fixture('2026-11-25', 999, 'foreign'), fixture('2026-11-23', 0)];
boundary.db = { healthLog: { async findMany(query) {
    boundary.calls.push(query);
    if (boundary.fail) throw Error('private diagnostic fixture');
    const { where } = query;
    return rows.filter(row => row.userId === where.userId && row.weightKg.toNumber() > where.weightKg.gt
        && row.date <= where.date.lte && (!where.date.gte || row.date >= where.date.gte))
        .sort((a, b) => a.date - b.date).map(({ date, weightKg }) => ({ date, weightKg }));
} } };
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    const stub = specifier === '@/lib/auth' ? `export const auth={api:{getSession:()=>${ref}.session}};`
        : specifier === '@/lib/prisma' ? `export const prisma=${ref}.db;` : null;
    if (stub) return { url: 'data:text/javascript,' + encodeURIComponent(stub), shortCircuit: true };
    if (specifier.startsWith('@/')) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return nextResolve(specifier, context);
} });
const { GET } = await import('../src/app/api/dashboard/widgets/route.ts');
const { dashboardWidgetReaders } = await import('../src/features/dashboard/server/dashboard-widgets.ts');
const call = query => GET(new Request(`http://localhost/api/dashboard/widgets?${query}`));

beforeEach(() => { boundary.calls = []; boundary.fail = false; boundary.session = { user: { id: 'owner' } }; });

test('all six Weight ranges reach the real widget query and preserve every original reading', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-25T08:00:00Z') });
    for (const range of financeTrendRanges) {
        const response = await call(`widget=weightTrend&timeZone=Asia/Kolkata&range=${range}`);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
        const result = await response.json(), start = financeTrendStart('2026-11', range);
        assert.deepEqual(result, rows.filter(row => row.userId === 'owner' && row.weightKg.toNumber() > 0
            && row.date <= day('2026-11-25') && (!start || row.date >= day(start + '-01')))
            .map(({ date, weightKg }) => ({ date: date.toISOString().slice(0, 10), weightKg: weightKg.toNumber() })));
        const query = boundary.calls.at(-1);
        assert.deepEqual(query.select, { date: true, weightKg: true });
        assert.deepEqual(query.orderBy, { date: 'asc' });
        assert.equal(query.take, undefined);
        assert.equal(query.where.userId, 'owner');
        assert.equal(query.where.date.gte?.toISOString().slice(0, 10), start ? start + '-01' : undefined);
    }
    const response = await call('widget=weightTrend&timeZone=Asia/Kolkata');
    assert.equal(response.status, 200);
    assert.equal(boundary.calls.at(-1).where.date.gte.toISOString().slice(0, 10), '2026-09-01');
});

test('viewer-local midnight, month and leap-year boundaries use calendar dates', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-24T20:00:00Z') });
    for (const [zone, today] of [['Asia/Kolkata', '2026-11-25'], ['America/Los_Angeles', '2026-11-24']]) {
        await call(`widget=weightTrend&timeZone=${zone}&range=All`);
        assert.equal(boundary.calls.at(-1).where.date.lte.toISOString().slice(0, 10), today);
    }
    for (const [today, range, start] of [['2027-01-01', '3M', '2026-11-01'], ['2024-02-29', '1Y', '2023-03-01']]) {
        await dashboardWidgetReaders.weightTrend(boundary.db, 'owner', today, range);
        assert.equal(boundary.calls.at(-1).where.date.gte.toISOString().slice(0, 10), start);
        assert.equal(boundary.calls.at(-1).where.date.lte.toISOString().slice(0, 10), today);
    }
});

test('widget authentication, query validation, empty data and safe errors are preserved', async t => {
    boundary.session = null;
    assert.equal((await call('widget=weightTrend&timeZone=UTC')).status, 401);
    boundary.session = { user: { id: 'owner' } };
    for (const query of ['widget=weightTrend', 'widget=weightTrend&timeZone=invalid',
        'widget=weightTrend&timeZone=UTC&timeZone=Asia/Kolkata', 'widget=weightTrend&timeZone=UTC&range=90D',
        'widget=weightTrend&timeZone=UTC&range=3M&range=All', 'widget=measurements&timeZone=UTC&range=3M',
        'widget=weightTrend&timeZone=UTC&userId=foreign']) assert.equal((await call(query)).status, 400);
    assert.equal(boundary.calls.length, 0);
    boundary.session = { user: { id: 'no-records' } };
    assert.deepEqual(await (await call('widget=weightTrend&timeZone=UTC&range=All')).json(), []);
    boundary.fail = true;
    const log = t.mock.method(console, 'error', () => {});
    const response = await call('widget=weightTrend&timeZone=UTC');
    assert.equal(response.status, 500);
    assert.doesNotMatch(JSON.stringify(await response.json()), /private diagnostic/);
    assert.deepEqual(log.mock.calls[0].arguments[1], { errorClass: 'Error' });
});

test.after(() => { hooks.deregister(); delete globalThis[key]; });
