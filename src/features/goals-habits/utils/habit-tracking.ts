import { addCalendarDays, calendarStorageDate, correctionWindow, requireCalendarDate } from "./calendar";
import type { PeriodSnapshot } from "./domain-types";
import { frequencyEligible, weeklyTargetProgress } from "./habit-progress";
import { resolveHabitPeriod } from "./habit-periods";

export function habitMonthBounds(month: string) {
    const first = requireCalendarDate(month + "-01");
    const date = calendarStorageDate(first);
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    return { first, last: date.toISOString().slice(0, 10), days: date.getUTCDate() };
}

export function shiftHabitMonth(month: string, offset: -1 | 1) {
    const date = calendarStorageDate(habitMonthBounds(month).first);
    date.setUTCMonth(date.getUTCMonth() + offset);
    const year = date.getUTCFullYear();
    return year >= 1000 && year <= 9999 ? date.toISOString().slice(0, 7) : null;
}

export function completionBlock(period: PeriodSnapshot | null, date: string, completions: readonly string[]) {
    if (!period || !frequencyEligible(period, date)) return "NOT_SCHEDULED" as const;
    if (period.frequencyType === "WEEKLY_TARGET" && !weeklyTargetProgress(completions, date, period.weeklyTarget!).canAddCompletion) {
        return "WEEKLY_TARGET_REACHED" as const;
    }
    return null;
}

export function habitCalendarDays(month: string, today: string, periods: readonly PeriodSnapshot[], completions: readonly string[]) {
    const { first, days } = habitMonthBounds(month);
    return habitTrackingDays(first, days, today, periods, completions);
}

export function habitTrackingDays(first: string, days: number, today: string, periods: readonly PeriodSnapshot[], completions: readonly string[]) {
    const done = new Set(completions);
    return Array.from({ length: days }, (_, offset) => {
        const date = addCalendarDays(first, offset);
        const period = resolveHabitPeriod(periods, date);
        const future = date > today;
        const completed = !future && done.has(date);
        const editable = correctionWindow(date, today).allowed;
        const blocked = editable && !completed ? completionBlock(period, date, completions) : null;
        const state = future ? "FUTURE" : completed ? "COMPLETED" : !period ? "UNSCHEDULED"
            : period.lifecycleState === "PAUSED" ? "PAUSED" : period.lifecycleState === "ARCHIVED" ? "ARCHIVED"
            : period.frequencyType === "WEEKLY_TARGET" ? "FLEXIBLE"
            : frequencyEligible(period, date) ? "SCHEDULED" : "UNSCHEDULED";
        const action = !editable ? null : completed ? "UNDO" as const : blocked ? null : "COMPLETE" as const;
        return { date, state, action, quotaReached: blocked === "WEEKLY_TARGET_REACHED" };
    });
}

export type HabitCalendarDay = ReturnType<typeof habitCalendarDays>[number];
