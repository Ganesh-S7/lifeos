export const goalsHabitsPath = "/goals-habits";
export const goalsHabitsApi = "/api" + goalsHabitsPath;

export const overviewRanges = ["7", "30", "60"] as const;
export type OverviewRange = typeof overviewRanges[number];

export function overviewRange(value: string | null): OverviewRange {
    return value === "7" || value === "60" ? value : "30";
}
