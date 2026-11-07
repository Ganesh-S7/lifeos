const ZERO = BigInt(0);
const HUNDRED = BigInt(100);
const BASIS_POINTS = BigInt(10_000);
const decimalPattern = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/;

export function isMeasurableDecimal(value: unknown): value is string {
    return typeof value === "string" && decimalPattern.test(value);
}

export function decimalMinorUnits(value: string): bigint {
    if (!isMeasurableDecimal(value)) throw new Error("Use a non-negative DECIMAL(18,2) string with at most two decimal places.");
    const [whole, fraction = ""] = value.split(".");
    return BigInt(whole + fraction.padEnd(2, "0"));
}

export function normalizedDecimal(value: string): string {
    const units = decimalMinorUnits(value);
    return `${units / HUNDRED}.${String(units % HUNDRED).padStart(2, "0")}`;
}

/** Integer division floors the displayed percentage to two decimals, without floating point. */
export function progressRatio(current: bigint, target: bigint) {
    if (current < ZERO || target <= ZERO) throw new Error("Current progress must be non-negative and the target positive.");
    const basisPoints = current * BASIS_POINTS / target;
    return { percentage: `${basisPoints / HUNDRED}.${String(basisPoints % HUNDRED).padStart(2, "0")}`,
        visualPercent: Number(basisPoints > BASIS_POINTS ? BASIS_POINTS : basisPoints) / 100 };
}
