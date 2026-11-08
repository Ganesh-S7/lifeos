import { GoalStatus } from "../../../generated/prisma/enums";
import type { PrismaClient } from "../../../generated/prisma/client";
import { addCalendarDays, calendarDateFromStorage, calendarStorageDate } from "../utils/calendar";
import { listGoals, openGoalStatuses } from "./goal-service";
import { readTodayHabits } from "./habit-tracking-service";

export function readGoalsHabitsOverview(client: Pick<PrismaClient, "$transaction">, userId: string, today: string, days: 7 | 30 | 60,
    { eligibleHabitPreviewOnly = false, includeGoalMilestoneCounts = false } = {}) {
    const start = addCalendarDays(today, 1 - days);
    return client.$transaction(async (tx) => {
        const [statuses, todayHabits, habitCount, completions, activeGoals] = await Promise.all([
            tx.goal.groupBy({ by: ["status"], where: { userId }, _count: { _all: true } }),
            readTodayHabits(tx, userId, today, 8, eligibleHabitPreviewOnly),
            tx.habit.count({ where: { userId } }),
            // The unique habitId/completedOn key makes each row one distinct habit completion for its date.
            tx.habitCompletion.groupBy({
                by: ["completedOn"], where: { habit: { userId }, completedOn: {
                    gte: calendarStorageDate(start), lte: calendarStorageDate(today),
                } }, _count: { _all: true },
            }),
            listGoals(tx, userId, { view: "ACTIVE", sort: "updated-desc", limit: 5, offset: 0 }, { includeMilestoneCounts: includeGoalMilestoneCounts }),
        ]);

        const statusCounts = Object.fromEntries(Object.values(GoalStatus).map((status) => [status, 0])) as Record<GoalStatus, number>;
        for (const { status, _count } of statuses) statusCounts[status] = _count._all;
        const counts = new Map(completions.map(({ completedOn, _count }) => [calendarDateFromStorage(completedOn), _count._all]));
        const activity = Array.from({ length: days }, (_, index) => {
            const date = addCalendarDays(start, index);
            return { date, count: counts.get(date) ?? 0 };
        });
        return {
            days, statusCounts, goalCount: Object.values(statusCounts).reduce((total, count) => total + count, 0),
            openGoalCount: openGoalStatuses.reduce((total, status) => total + statusCounts[status], 0),
            completedGoalCount: statusCounts.COMPLETED,
            habitCount, activeHabitCount: todayHabits.activeCount,
            todayProgress: { completed: todayHabits.completedCount, eligible: todayHabits.completedCount + todayHabits.pendingCount },
            todayHabits, activity, activeGoals: activeGoals.goals,
            ...(includeGoalMilestoneCounts ? { goalMilestoneCounts: activeGoals.milestoneCounts } : {}),
        };
    }, { isolationLevel: "RepeatableRead" });
}

export type GoalsHabitsOverview = Awaited<ReturnType<typeof readGoalsHabitsOverview>>;
