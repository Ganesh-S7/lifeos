import './helpers/register-typescript.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { categoryColour, spendingCategoryColours } = await import('../src/features/dashboard/utils/category-colour.ts');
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
        assert.deepEqual(projected.map(row => row.amount), [...rows].sort((a,b)=>b.amount-a.amount).map(row=>row.amount));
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

test('spending order handles empty, equal amounts and one dominant category without mutating data', () => {
    assert.deepEqual(spendingCategoryColours([]), []);
    const tied = [{category:'Zebra',amount:10},{category:'alpha',amount:10},{category:'Beta',amount:10}];
    assert.deepEqual(spendingCategoryColours(tied).map(row=>row.category), ['alpha','Beta','Zebra']);
    const dominant = [...tied,{category:'Rent',amount:99999}];
    const before = structuredClone(dominant);
    const projected = spendingCategoryColours(dominant);
    assert.equal(projected[0].category,'Rent');
    assert.equal(projected[0].fill,'var(--chart-income)');
    assert.deepEqual(dominant,before);
});
