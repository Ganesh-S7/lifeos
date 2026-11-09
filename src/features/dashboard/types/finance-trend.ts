export const financeTrendRanges = ["3M", "6M", "1Y", "2Y", "3Y", "All"] as const;
export type FinanceTrendRange = typeof financeTrendRanges[number];
export const defaultFinanceTrendRange = "6M" satisfies FinanceTrendRange;

const monthCounts = { "3M": 3, "6M": 6, "1Y": 12, "2Y": 24, "3Y": 36 } as const;

function shiftFinanceMonth(month: string, offset: number) {
    const date = new Date(`${month}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + offset);
    return date.toISOString().slice(0, 7);
}

export function financeTrendStart(currentMonth: string, range: FinanceTrendRange) {
    return range === "All" ? undefined : shiftFinanceMonth(currentMonth, 1 - monthCounts[range]);
}

export type FinanceTrendPoint = {
    month: string;
    source: "historical" | "live";
    income: number;
    expenses: number | null;
    savings: number | null;
};
