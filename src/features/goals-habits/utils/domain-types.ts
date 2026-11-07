import type { HabitFrequencyType, HabitLifecycleState, HabitRestoreState } from "../../../generated/prisma/enums";

export interface HabitConfiguration {
    lifecycleState: HabitLifecycleState;
    frequencyType: HabitFrequencyType;
    /** ISO weekdays, Monday=1 through Sunday=7, unique and sorted. */
    selectedWeekdays: number[];
    weeklyTarget: number | null;
    restoreState: HabitRestoreState | null;
}

export interface PeriodSnapshot extends HabitConfiguration {
    id: string;
    effectiveFrom: string;
    effectiveTo: string | null;
}

export type HabitSchedule = Pick<HabitConfiguration, "frequencyType" | "selectedWeekdays" | "weeklyTarget">;

export interface HabitPeriodPlan {
    habitId: string;
    expectedVersion: number;
    /** Only interval endpoints may be closed; prior configurations are never overwritten. */
    close: { id: string; expectedEffectiveTo: string | null; effectiveTo: string }[];
    create: (HabitConfiguration & { effectiveFrom: string; effectiveTo: string | null })[];
}
