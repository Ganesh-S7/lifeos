import './helpers/register-typescript.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { WidgetRangeCache, widgetRangeCacheKey: key } = await import('../src/features/dashboard/utils/widget-range-cache.ts');

test('range cache reuses valid data and isolates owner, range, timezone, calendar day and save/retry revision', () => {
    const cache = new WidgetRangeCache();
    const args = ['owner', '/weight?range=3M', 'Asia/Kolkata', '2026-11-25'];
    const data = [{ date: '2026-11-25', weightKg: 65.25 }];
    cache.write(key(...args), data, '0:0', 1000);
    assert.equal(cache.read(key(...args), '0:0', 59999).data, data);
    for (const [index, value] of [[0, 'foreign'], [1, '/weight?range=All'], [2, 'UTC'], [3, '2026-11-26']]) {
        const changed = [...args]; changed[index] = value;
        assert.equal(cache.read(key(...changed), '0:0', 2000), undefined);
    }
    assert.equal(cache.read(key(...args), '1:0', 2000), undefined);
    assert.equal(cache.read(key(...args), '0:1', 2000), undefined);
    assert.equal(cache.read(key(...args), '0:0', 61000), undefined);
    assert.equal(cache.read(key(...args), '0:0', 999), undefined);
    cache.write(key(...args), [], '1:0', 2000);
    assert.deepEqual(cache.read(key(...args), '1:0', 2000).data, []);
});

test('range cache bounds retained entries', () => {
    const cache = new WidgetRangeCache();
    for (let i = 0; i < 13; i++) cache.write(String(i), i, '0:0', 0);
    assert.equal(cache.read('0', '0:0', 1), undefined);
    assert.equal(cache.read('12', '0:0', 1).data, 12);
});
