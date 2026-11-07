import type { PrismaClient } from "../../../generated/prisma/client";
import { addCalendarDays, calendarDateFromStorage, calendarStorageDate, mondayWeek } from "../utils/calendar";
import { resolveHabitPeriod } from "../utils/habit-periods";
import { scheduledWeekProgress, weeklyTargetProgress } from "../utils/habit-progress";
import { habitTrackingDays } from "../utils/habit-tracking";
import { habitPeriodDto } from "./foundation-dto";
import { effectiveOn } from "./habit-service";

export async function readHabitWeek(client: Pick<PrismaClient, "habit">, userId: string, today: string, offset: number) {
    const week = mondayWeek(today);
    const from = calendarStorageDate(week.start);
    const through = calendarStorageDate(week.end);
    const active = { ...effectiveOn(calendarStorageDate(today)), lifecycleState: "ACTIVE" as const };
    const size = 20;
    const rows = await client.habit.findMany({
        where: { userId, periods: { some: active } },
        orderBy: [{ name: "asc" }, { id: "asc" }], skip: offset, take: size + 1,
        select: {
            id: true, name: true, category: true,
            goal: { select: { id: true, title: true, userId: true } },
            periods: { where: { effectiveFrom: { lte: through }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: from } }] } },
            completions: { where: { completedOn: { gte: from, lte: through } }, select: { completedOn: true } },
        },
    });

    return {
        today, dates: Array.from({ length: 7 }, (_, index) => addCalendarDays(week.start, index)),
        nextOffset: rows.length > size && offset + size <= 999999 ? offset + size : null,
        habits: rows.slice(0, size).flatMap(({ id, name, category, goal, periods, completions }) => {
            const snapshots = periods.map(habitPeriodDto);
            const current = resolveHabitPeriod(snapshots, today);
            if (current?.lifecycleState !== "ACTIVE") return [];
            const done = completions.map(({ completedOn }) => calendarDateFromStorage(completedOn));
            const weekly = current.weeklyTarget === null ? null : weeklyTargetProgress(done, today, current.weeklyTarget);
            const progress = weekly ? { completed: weekly.actual, total: weekly.target }
                : scheduledWeekProgress(snapshots, done, today, week.start);
            return [{
                id, name, category, linkedGoal: goal?.userId === userId ? { id: goal.id, title: goal.title } : null,
                ...progress, targetAchieved: weekly?.targetAchieved ?? false,
                days: habitTrackingDays(week.start, 7, today, snapshots, done),
            }];
        }),
    };
}

export type HabitWeek = Awaited<ReturnType<typeof readHabitWeek>>;
