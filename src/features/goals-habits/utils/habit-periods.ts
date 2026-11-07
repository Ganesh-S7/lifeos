import { habitConfigurationSchema, habitScheduleSchema, versionSchema } from "../schemas/foundation-schema";
import { nextMonday, requireCalendarDate } from "./calendar";
import type { HabitConfiguration, HabitPeriodPlan, HabitSchedule, PeriodSnapshot } from "./domain-types";

export function configuration(period: HabitConfiguration): HabitConfiguration {
    return habitConfigurationSchema.parse({ lifecycleState: period.lifecycleState, frequencyType: period.frequencyType,
        selectedWeekdays: [...period.selectedWeekdays], weeklyTarget: period.weeklyTarget, restoreState: period.restoreState });
}

export function isZeroLength(period: Pick<PeriodSnapshot, "effectiveFrom" | "effectiveTo">) {
    return period.effectiveFrom === period.effectiveTo;
}

export function assertPeriodTimeline(periods: readonly PeriodSnapshot[]): void {
    if (new Set(periods.map((period) => period.id)).size !== periods.length) throw new Error("Period IDs must be unique.");
    for (const period of periods) {
        requireCalendarDate(period.effectiveFrom); configuration(period);
        if (period.effectiveTo !== null) {
            requireCalendarDate(period.effectiveTo);
            if (period.effectiveTo < period.effectiveFrom) throw new Error("A period cannot end before it starts.");
        }
    }
    const valid = periods.filter((period) => !isZeroLength(period)).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    for (let i = 1; i < valid.length; i++) {
        const previous = valid[i - 1];
        if (previous.effectiveTo === null || previous.effectiveTo > valid[i].effectiveFrom) throw new Error("Habit periods must not overlap.");
    }
}

export function resolveHabitPeriod(periods: readonly PeriodSnapshot[], date: string): PeriodSnapshot | null {
    requireCalendarDate(date); assertPeriodTimeline(periods);
    return periods.find((period) => !isZeroLength(period) && period.effectiveFrom <= date &&
        (period.effectiveTo === null || date < period.effectiveTo)) ?? null;
}

/** Initial stored period date anchors creation, including superseded snapshots.
 * Never derive this date again from createdAt in a changed viewer timezone. */
export function habitStartDate(periods: readonly PeriodSnapshot[]): string | null {
    assertPeriodTimeline(periods);
    return periods.length ? periods.reduce((start, period) => period.effectiveFrom < start ? period.effectiveFrom : start, periods[0].effectiveFrom) : null;
}

export function weekdaysToMask(days: readonly number[]): number {
    if (new Set(days).size !== days.length || days.some((day) => !Number.isInteger(day) || day < 1 || day > 7)) throw new Error("Use unique ISO weekdays 1 through 7.");
    return days.reduce((mask, day) => mask | (1 << (day - 1)), 0);
}

export function weekdaysFromMask(mask: number): number[] {
    if (!Number.isInteger(mask) || mask < 0 || mask > 127) throw new Error("Invalid weekday mask.");
    return Array.from({ length: 7 }, (_, index) => index + 1).filter((day) => (mask & (1 << (day - 1))) !== 0);
}

export type HabitChange = { action: "SCHEDULE"; schedule: HabitSchedule } | { action: "PAUSE" | "RESUME" | "ARCHIVE" | "RESTORE" };

export class HabitTimelineConflict extends Error {}
export class InvalidHabitLifecycle extends Error {}

export function isPendingWeeklyTarget(current: PeriodSnapshot, next: PeriodSnapshot, today: string) {
    return next.effectiveFrom === nextMonday(today) && current.effectiveTo === next.effectiveFrom &&
        next.effectiveTo === null && current.frequencyType === "WEEKLY_TARGET" && next.frequencyType === "WEEKLY_TARGET" &&
        current.weeklyTarget !== next.weeklyTarget && current.lifecycleState === next.lifecycleState &&
        current.restoreState === next.restoreState;
}

/**
 * Pure write plan, not a CRUD service. The caller MUST read periods and apply all
 * closures/creates with a matching owner+version CAS in one Serializable transaction.
 * No plan updates configuration payloads or completion rows.
 */
export function planHabitChange(state: { habitId: string; version: number; periods: readonly PeriodSnapshot[] },
    change: HabitChange, today: string, expectedVersion: number): HabitPeriodPlan {
    requireCalendarDate(today); versionSchema.parse(expectedVersion);
    if (state.version !== expectedVersion) throw new Error("Concurrent habit modification.");
    const current = resolveHabitPeriod(state.periods, today);
    if (!current) throw new HabitTimelineConflict("This habit has no effective schedule on the current date in your timezone.");
    const monday = nextMonday(today);
    const futures = state.periods.filter((period) => !isZeroLength(period) && period.effectiveFrom > today);
    if (futures.length > 1 || futures.some((period) => !isPendingWeeklyTarget(current, period, today))) {
        throw new HabitTimelineConflict("A later change is already effective in another calendar date. Check your timezone before editing the schedule.");
    }
    const pending = futures[0];
    const plan: HabitPeriodPlan = { habitId: state.habitId, expectedVersion, close: [], create: [] };
    const close = (period: PeriodSnapshot, end: string) => {
        const existing = plan.close.find((item) => item.id === period.id);
        if (existing && existing.effectiveTo !== end) throw new Error("Conflicting interval closures.");
        if (!existing && period.effectiveTo !== end) plan.close.push({ id: period.id, expectedEffectiveTo: period.effectiveTo, effectiveTo: end });
    };
    const finish = () => {
        const adjusted = state.periods.map((period) => ({ ...period, effectiveTo: plan.close.find((item) => item.id === period.id)?.effectiveTo ?? period.effectiveTo }));
        assertPeriodTimeline([...adjusted, ...plan.create.map((period, index) => ({ ...period, id: `__planned__${index}` }))]);
        return plan;
    };
    const previous = configuration(current);
    let next = configuration(current);
    let keepPending = Boolean(pending);
    if (change.action === "SCHEDULE") {
        const schedule = habitScheduleSchema.parse(change.schedule);
        next = configuration({ ...next, ...schedule });
        if (current.frequencyType === "WEEKLY_TARGET" && schedule.frequencyType === "WEEKLY_TARGET") {
            if (schedule.weeklyTarget === (pending?.weeklyTarget ?? current.weeklyTarget)) return plan;
            if (pending) close(pending, pending.effectiveFrom);
            if (schedule.weeklyTarget !== current.weeklyTarget) {
                close(current, monday);
                plan.create.push({ ...next, effectiveFrom: monday, effectiveTo: null });
                return finish();
            }
            // Requesting the current target cancels any pending change.
        } else if (JSON.stringify(next) === JSON.stringify(previous)) return plan;
        keepPending = false;
    } else {
        switch (change.action) {
            case "PAUSE":
                if (next.lifecycleState === "ARCHIVED") throw new InvalidHabitLifecycle("Restore an archived habit before pausing it.");
                next.lifecycleState = "PAUSED"; break;
            case "RESUME":
                if (next.lifecycleState === "ARCHIVED") throw new InvalidHabitLifecycle("Restore an archived habit before resuming it.");
                next.lifecycleState = "ACTIVE"; break;
            case "ARCHIVE":
                if (next.lifecycleState === "ARCHIVED") return plan;
                next.restoreState = next.lifecycleState; next.lifecycleState = "ARCHIVED"; break;
            case "RESTORE":
                if (next.lifecycleState !== "ARCHIVED") return plan;
                if (!next.restoreState) throw new Error("Archived habits require a restore state.");
                next.lifecycleState = next.restoreState; next.restoreState = null; break;
        }
        if (JSON.stringify(next) === JSON.stringify(previous)) return plan;
    }
    close(current, today);
    if (pending) close(pending, pending.effectiveFrom);
    plan.create.push({ ...next, effectiveFrom: today, effectiveTo: keepPending ? monday : null });
    if (keepPending && pending) plan.create.push({ ...next, weeklyTarget: pending.weeklyTarget, effectiveFrom: monday, effectiveTo: null });
    return finish();
}
