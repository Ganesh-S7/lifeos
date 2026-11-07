import type { Goal, GoalMilestone, Habit, HabitPeriod, HabitCompletion } from "../../../generated/prisma/client";
import { calendarDateFromStorage } from "../utils/calendar";
import { weekdaysFromMask } from "../utils/habit-periods";

export function goalDto(row: Goal) {
    return { id: row.id, title: row.title, trackingType: row.trackingType, category: row.category, description: row.description,
        targetDate: row.targetDate && calendarDateFromStorage(row.targetDate), status: row.status,
        currentValue: row.currentValue?.toFixed(2) ?? null, targetValue: row.targetValue?.toFixed(2) ?? null, unit: row.unit,
        version: row.version, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
export function goalMilestoneDto(row: GoalMilestone) {
    return { id: row.id, goalId: row.goalId, title: row.title, isCompleted: row.isCompleted, position: row.position,
        createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
export function habitDto(row: Habit) {
    return { id: row.id, goalId: row.goalId, name: row.name, description: row.description, category: row.category,
        version: row.version, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
export function habitPeriodDto(row: HabitPeriod) {
    return { id: row.id, habitId: row.habitId, effectiveFrom: calendarDateFromStorage(row.effectiveFrom),
        effectiveTo: row.effectiveTo && calendarDateFromStorage(row.effectiveTo), lifecycleState: row.lifecycleState,
        frequencyType: row.frequencyType, selectedWeekdays: weekdaysFromMask(row.selectedWeekdays), weeklyTarget: row.weeklyTarget,
        restoreState: row.restoreState, createdAt: row.createdAt.toISOString() };
}
export function habitCompletionDto(row: HabitCompletion) {
    return { id: row.id, habitId: row.habitId, completedOn: calendarDateFromStorage(row.completedOn), createdAt: row.createdAt.toISOString() };
}
export type GoalDto = ReturnType<typeof goalDto>;
export type GoalMilestoneDto = ReturnType<typeof goalMilestoneDto>;
export type HabitDto = ReturnType<typeof habitDto>;
export type HabitPeriodDto = ReturnType<typeof habitPeriodDto>;
export type HabitCompletionDto = ReturnType<typeof habitCompletionDto>;
