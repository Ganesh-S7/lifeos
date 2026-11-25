import './helpers/register-typescript.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { categoryColour, separateCategoryNeighbours, spendingCategoryColours } = await import('../src/features/dashboard/utils/category-colour.ts');
const { builtInExpenseCategories } = await import('../src/features/finance/utils/expense-categories.ts');

const categories = count => Array.from({ length: count }, (_, index) => ({ category: `Category ${index}`, amount: count - index }));
const mapping = rows => Object.fromEntries(rows.map(({ category }) => [category, categoryColour(category)]));
function luminance(hex) {
    const rgb = hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255)
        .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);

test('the seven existing theme tokens bind to stable built-in identities', () => {
    assert.equal(new Set(builtInExpenseCategories.map(name => categoryColour(name).fill)).size, 7);
    assert.ok(builtInExpenseCategories.every(name => categoryColour(name).fill.startsWith('var(--chart-')));
    assert.deepEqual(categoryColour('  FOOD '), categoryColour('Food'));
    assert.deepEqual(categoryColour('Ｎｅｗ   Category'), categoryColour('new category'));
});

for (const count of [7, 15, 30, 50]) {
    test(`${count} categories retain deterministic, unique theme colours after ranking and insertion`, () => {
        const rows = categories(count), original = mapping(rows);
        assert.deepEqual(mapping([...rows].reverse()), original);
        assert.deepEqual(mapping(rows.map(row => ({ ...row, amount: row.amount * 99 }))), original);
        const expanded = mapping([{ category: 'A newly inserted category' }, ...rows]);
        for (const row of rows) assert.deepEqual(expanded[row.category], original[row.category]);
        assert.deepEqual(mapping(categories(count)), original);
        assert.equal(new Set(Object.values(original).map(colour => colour.light)).size, count);
        assert.equal(new Set(Object.values(original).map(colour => colour.dark)).size, count);
        for (const colour of Object.values(original)) {
            assert.match(colour.light, /^#[a-f0-9]{6}$/);
            assert.match(colour.dark, /^#[a-f0-9]{6}$/);
            assert.ok(contrast(colour.light, '#f5f5f5') >= 3, colour.light);
            assert.ok(contrast(colour.dark, '#10151c') >= 3, colour.dark);
            assert.equal(colour.fill, `light-dark(${colour.light}, ${colour.dark})`);
        }
    });
    test(`${count} donut entries preserve all data and separate neighbouring hues without recolouring`, () => {
        const rows = categories(count), before = structuredClone(rows);
        const ordered = separateCategoryNeighbours(rows);
        assert.deepEqual(rows, before);
        assert.equal(new Set(ordered.map(row => row.category)).size, count);
        assert.deepEqual(mapping(ordered), mapping(rows));
        assert.deepEqual(separateCategoryNeighbours([...rows].reverse()).map(row => row.category), count <= 3
            ? [...rows].reverse().map(row => row.category) : ordered.map(row => row.category));
        if (count > 7) {
            const gaps = ordered.map((row, index) => {
                const gap = Math.abs(categoryColour(row.category).hue - categoryColour(ordered[(index + 1) % count].category).hue);
                return Math.min(gap, 360 - gap);
            });
            assert.ok(gaps.reduce((a, b) => a + b, 0) / count > 100);
        }
    });
}

for (const count of [7, 15, 30, 50]) {
    test(`${count} ranked spending categories share brand priority and deterministic tie-breaking`, () => {
        const rows = categories(count), before = structuredClone(rows);
        const projected = spendingCategoryColours(rows);
        assert.deepEqual(rows, before);
        assert.deepEqual(projected.slice(0, 3).map(row => row.fill), [
            'var(--chart-income)', 'var(--chart-category-brand-2)', 'var(--chart-category-brand-3)',
        ]);
        assert.deepEqual(spendingCategoryColours([...rows].reverse()), projected);
        const reordered = separateCategoryNeighbours(projected);
        assert.deepEqual(Object.fromEntries(reordered.map(row => [row.category, row.fill])),
            Object.fromEntries(projected.map(row => [row.category, row.fill])));
        for (const row of projected) {
            assert.ok(contrast(row.light, '#f5f5f5') >= 3);
            assert.ok(contrast(row.dark, '#10151c') >= 3);
        }
        const promoted = spendingCategoryColours(rows.map((row, index) => ({ ...row, amount: index === 4 ? count * 10 : row.amount })));
        assert.equal(promoted[0].category, rows[4].category);
        assert.equal(promoted[0].fill, 'var(--chart-income)');
        assert.notEqual(promoted.find(row => row.category === rows[0].category).fill, projected[0].fill);
        const tied = rows.map(row => ({ ...row, amount: 1 }));
        assert.deepEqual(spendingCategoryColours(tied), spendingCategoryColours(tied.reverse()));
    });
}
