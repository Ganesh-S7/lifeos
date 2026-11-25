import { builtInExpenseCategories, categoryNameKey } from "../../finance/utils/expense-categories";

// Bind the original palette to identities, never to a category's spending rank.
const palette = [
    ["income", "#5146d8", "#818cf8", 280],
    ["expenses", "#a65f70", "#d48d9d", 15],
    ["category-3", "#647c86", "#91adb7", 220],
    ["category-4", "#84708e", "#b49ec0", 310],
    ["category-5", "#7d805b", "#b1b48a", 110],
    ["category-6", "#5e738f", "#98acc8", 255],
    ["category-7", "#88746c", "#bea69b", 50],
] as const;

function identityHash(identity: string) {
    let hash = 2166136261;
    for (const character of identity) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    return (hash ^ (hash >>> 16)) >>> 0;
}

/** OKLCH provides perceptual lightness spacing; reduce chroma to stay in sRGB. */
function srgb(lightness: number, chroma: number, hue: number) {
    const angle = hue * Math.PI / 180;
    for (;;) {
        const a = chroma * Math.cos(angle), b = chroma * Math.sin(angle);
        const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
        const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
        const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
        const channels = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
        if (channels.every((value) => value >= 0 && value <= 1)) {
            return "#" + channels.map((value) => Math.round(255 * (value <= 0.0031308
                ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0")).join("");
        }
        chroma *= 0.9;
    }
}

/** The API groups by category label, so its normalized label is the identity key. */
export function categoryColour(identity: string) {
    const key = categoryNameKey(identity);
    const builtIn = builtInExpenseCategories.findIndex((name) => categoryNameKey(name) === key);
    if (builtIn !== -1) {
        const [token, light, dark, hue] = palette[builtIn];
        return { light, dark, hue, fill: `var(--chart-${token})` };
    }
    return generatedCategoryColour(key);
}

function generatedCategoryColour(key: string) {
    const hash = identityHash(key);
    // Golden-angle rotation distributes identities around the hue circle. Separate
    // lightness bands add differentiation without depending on the input dataset.
    const hue = ((hash % 1048576) * 137.50776405003785) % 360;
    const band = (hash >>> 20) % 3;
    const chroma = 0.12 + ((hash >>> 24) % 3) * 0.025;
    const light = srgb(0.51 + band * 0.055, chroma, hue);
    const dark = srgb(0.71 + band * 0.055, chroma, hue);
    return { light, dark, hue, fill: `light-dark(${light}, ${dark})` };
}

const brandPalette = [
    { fill: "var(--chart-income)", hue: 280, light: "#5146d8", dark: "#818cf8" },
    { fill: "var(--chart-category-brand-2)", hue: 315, light: "#8155a8", dark: "#bfa3e1" },
    { fill: "var(--chart-category-brand-3)", hue: 230, light: "#497e9f", dark: "#8cbfdc" },
] as const;

/** Deliberate visual policy: the top three colours follow spending RANK, not
 * identity. Other categories keep their deterministic identity colours. Compute
 * this projection once and share it with chart, labels, tooltip and dialog.
 * Equal amounts sort by normalized category identity, then the original label.
 */
export function spendingCategoryColours<T extends { category: string; amount: number }>(categories: readonly T[]) {
    const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
    return [...categories].sort((a, b) => b.amount - a.amount
        || compare(categoryNameKey(a.category), categoryNameKey(b.category)) || compare(a.category, b.category))
        .map((item, rank) => {
            const identity = categoryColour(item.category);
            const colour = brandPalette[rank] ?? (brandPalette.some(brand => brand.fill === identity.fill)
                ? generatedCategoryColour(categoryNameKey(item.category)) : identity);
            return { ...item, ...colour };
        });
}

/** Separate neighbouring hues by changing only donut order, never their colours.
 * The ranked category list stays untouched. This also avoids palette cycling.
 */
export function separateCategoryNeighbours<T extends { category: string; hue?: number }>(categories: readonly T[]): T[] {
    if (categories.length <= 3) return [...categories];
    const ordered = [...categories].sort((a, b) => (a.hue ?? categoryColour(a.category).hue) - (b.hue ?? categoryColour(b.category).hue)
        || a.category.localeCompare(b.category, "en"));
    const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
    let step = Math.floor(ordered.length / 2);
    while (gcd(step, ordered.length) !== 1) step++;
    return ordered.map((_, index) => ordered[index * step % ordered.length]);
}
