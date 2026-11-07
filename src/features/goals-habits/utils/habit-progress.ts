import { addCalendarDays, isoWeekday, mondayWeek, requireCalendarDate } from "./calendar";
import { habitStartDate, resolveHabitPeriod } from "./habit-periods";
import type { HabitConfiguration, PeriodSnapshot } from "./domain-types";

export function frequencyEligible(configuration: HabitConfiguration, date: string): boolean {
    requireCalendarDate(date);
    if (configuration.lifecycleState !== "ACTIVE") return false;
    return configuration.frequencyType !== "SELECTED_DAYS" || configuration.selectedWeekdays.includes(isoWeekday(date));
}

function distinctDates(values: readonly string[]): Set<string> {
    values.forEach(requireCalendarDate);
    return new Set(values);
}

/** Daily/Selected Days use each day's schedule. Flexible weekly days are not missed scheduled days. */
export function scheduledWeekProgress(periods: readonly PeriodSnapshot[], completions: readonly string[], date: string, createdOn: string | null = habitStartDate(periods)) {
    if (createdOn === null) return { completed: 0, total: 0 };
    requireCalendarDate(createdOn);
    const week = mondayWeek(date), done = distinctDates(completions);
    let completed = 0, total = 0;
    for (let offset = 0; offset < 7; offset++) {
        const day = addCalendarDays(week.start, offset);
        if (day < createdOn) continue;
        const period = resolveHabitPeriod(periods, day);
        if (period && period.frequencyType !== "WEEKLY_TARGET" && frequencyEligible(period, day)) {
            total++; if (done.has(day)) completed++;
        }
    }
    return { completed, total };
}

/** A weekly target is never prorated. Retain raw counts if earlier schedules allowed more. */
export function weeklyTargetProgress(completions: readonly string[], date: string, target: number) {
    if (!Number.isInteger(target) || target < 1 || target > 7) throw new Error("Weekly target must be 1 through 7.");
    const week = mondayWeek(date);
    const actual = [...distinctDates(completions)].filter((day) => day >= week.start && day < week.endExclusive).length;
    return { completed: Math.min(actual, target), actual, target, remaining: Math.max(0, target - actual), targetAchieved: actual >= target, canAddCompletion: actual < target };
}

export function eligibleForToday(periods: readonly PeriodSnapshot[], completions: readonly string[], today: string, createdOn: string | null = habitStartDate(periods)): boolean {
    if (createdOn === null) return false;
    requireCalendarDate(createdOn);
    const period = resolveHabitPeriod(periods, today);
    if (!period || today < createdOn || period.lifecycleState !== "ACTIVE") return false;
    // An active habit completed today remains visible, even after reaching its quota.
    if (completions.includes(today)) return true;
    if (period.frequencyType === "WEEKLY_TARGET") return weeklyTargetProgress(completions, today, period.weeklyTarget!).canAddCompletion;
    return frequencyEligible(period, today);
}
