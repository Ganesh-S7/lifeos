export const trendRanges = [
    { value: 7, label: "1 Week" },
    { value: 15, label: "15 Days" },
    { value: 30, label: "30 Days" },
    { value: 60, label: "60 Days" },
    { value: 90, label: "90 Days" },
] as const;

export type TrendRange = typeof trendRanges[number]["value"];
