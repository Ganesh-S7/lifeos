import type { Prisma, PrismaClient } from "../../../generated/prisma/client";
import { addCalendarDays, calendarDateFromStorage, calendarStorageDate, correctionWindow, mondayWeek } from "../utils/calendar";
import { eligibleForToday, frequencyEligible, weeklyTargetProgress } from "../utils/habit-progress";
import { resolveHabitPeriod } from "../utils/habit-periods";
import { completionBlock, habitCalendarDays, habitMonthBounds } from "../utils/habit-tracking";
import { ownedVersionWhere } from "../utils/ownership";
import { habitPeriodDto } from "./foundation-dto";
import { effectiveOn, habitConflict, HabitError, habitNotFound, habitTransaction } from "./habit-service";

const completedDates = (rows: { completedOn: Date }[]) => rows.map(({ completedOn }) => calendarDateFromStorage(completedOn));

function completionWeek(date: string) {
    const { start, end } = mondayWeek(date);
    return { gte: calendarStorageDate(start), lte: calendarStorageDate(end) };
}

export async function readHabitCalendar(client: Pick<PrismaClient, "habit">, userId: string, id: string, month: string, today: string) {
    const { first, last } = habitMonthBounds(month);
    const from = calendarStorageDate(first);
    const through = calendarStorageDate(last);
    const oldest = addCalendarDays(today, -7);
    // Only editable dates need out-of-month completions for their quota check.
    const earliestEditable = first > oldest ? first : oldest;
    const latestEditable = last < today ? last : today;
    const firstWeek = earliestEditable <= latestEditable ? completionWeek(earliestEditable) : null;
    const lastWeek = earliestEditable <= latestEditable ? completionWeek(latestEditable) : null;

    const habit = await client.habit.findUnique({
        where: { id, userId },
        select: {
            periods: { where: { effectiveFrom: { lte: through }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: from } }] } },
            completions: {
                where: { completedOn: {
                    gte: firstWeek && firstWeek.gte < from ? firstWeek.gte : from,
                    lte: lastWeek && lastWeek.lte > through ? lastWeek.lte : through,
                } },
                select: { completedOn: true },
            },
        },
    });
    if (!habit) throw habitNotFound();
    return { month, today, days: habitCalendarDays(month, today, habit.periods.map(habitPeriodDto), completedDates(habit.completions)) };
}

type Writer = Pick<PrismaClient, "$transaction">;

export function setHabitCompletion(client: Writer, userId: string, id: string, date: string, today: string, completed: boolean, confirmed: boolean) {
    return habitTransaction(client, async (tx) => {
        // Lock the same parent row that schedule and lifecycle writes claim. Lock before any child reads.
        const [habit] = await tx.$queryRaw<{ version: number }[]>`
            SELECT version FROM habits WHERE id = ${id} AND userId = ${userId} FOR UPDATE
        `;
        if (!habit) throw habitNotFound();

        const window = correctionWindow(date, today);
        if (!window.allowed) throw new HabitError("OUTSIDE_CORRECTION_WINDOW", "Choose today or one of the previous seven days.", 400);
        if (window.requiresConfirmation && !confirmed) {
            throw new HabitError("CONFIRM_BACKDATE", "Confirm the habit and past date before changing its completion.", 400);
        }

        const completedOn = calendarStorageDate(date);
        const existing = await tx.habitCompletion.findUnique({ where: { habitId_completedOn: { habitId: id, completedOn } }, select: { id: true } });
        // Duplicate PUT and DELETE preserve the existing completion and parent version.
        if (Boolean(existing) === completed) return { date, completed, version: habit.version };

        if (completed) {
            const periods = await tx.habitPeriod.findMany({ where: { habitId: id, ...effectiveOn(completedOn) } });
            const period = resolveHabitPeriod(periods.map(habitPeriodDto), date);
            const week = period?.frequencyType === "WEEKLY_TARGET" && period.lifecycleState === "ACTIVE"
                ? completedDates(await tx.habitCompletion.findMany({
                    where: { habitId: id, completedOn: completionWeek(date) }, select: { completedOn: true },
                })) : [];
            const blocked = completionBlock(period, date, week);
            if (blocked === "NOT_SCHEDULED") throw new HabitError(blocked, "This habit is not scheduled on the selected date.", 400);
            if (blocked === "WEEKLY_TARGET_REACHED") throw new HabitError(blocked, "The weekly target has already been reached.", 409);
            await tx.habitCompletion.create({ data: { habitId: id, completedOn } });
        } else {
            // Undo removes an actual record even if a later schedule or lifecycle change made this date inactive.
            await tx.habitCompletion.delete({ where: { habitId_completedOn: { habitId: id, completedOn } } });
        }

        const claim = await tx.habit.updateMany({
            where: ownedVersionWhere(userId, id, habit.version), data: { version: { increment: 1 } },
        });
        if (claim.count !== 1) throw habitConflict();
        return { date, completed, version: habit.version + 1 };
    });
}

export async function readTodayHabits(client: Pick<PrismaClient, "habit">, userId: string, today: string, previewLimit?: number,
    eligiblePreviewOnly = false) {
    const active = { ...effectiveOn(calendarStorageDate(today)), lifecycleState: "ACTIVE" } satisfies Prisma.HabitPeriodWhereInput;
    const week = completionWeek(today);
    const readPage = (cursor?: string) => client.habit.findMany({
        where: { userId, periods: { some: active } },
        select: {
            id: true, name: true,
            periods: { where: active },
            completions: { where: { completedOn: week }, select: { completedOn: true } },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: previewLimit === undefined ? undefined : 100,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    function summarize(row: Awaited<ReturnType<typeof readPage>>[number]) {
        const periods = row.periods.map(habitPeriodDto);
        const period = resolveHabitPeriod(periods, today);
        if (!period) return null;
        const dates = completedDates(row.completions);
        const completed = dates.includes(today);
        if (!completed && !frequencyEligible(period, today)) return null;
        const weekly = period.frequencyType === "WEEKLY_TARGET" ? weeklyTargetProgress(dates, today, period.weeklyTarget!) : null;
        return {
            id: row.id, name: row.name, completed, weekly,
            pending: !completed && eligibleForToday(periods, dates, today, period.effectiveFrom),
        };
    }
    const habits: NonNullable<ReturnType<typeof summarize>>[] = [];
    let firstPending: typeof habits[number] | undefined;
    let firstCompleted: typeof habits[number] | undefined;
    let activeCount = 0;
    let scheduledCount = 0;
    let completedCount = 0;
    let pendingCount = 0;
    let cursor: string | undefined;
    do {
        const rows = await readPage(cursor);
        activeCount += rows.length;
        for (const row of rows) {
            const habit = summarize(row);
            if (!habit) continue;
            scheduledCount++;
            completedCount += Number(habit.completed);
            pendingCount += Number(habit.pending);
            if (eligiblePreviewOnly && habit.pending) firstPending ??= habit;
            if (eligiblePreviewOnly && habit.completed) firstCompleted ??= habit;
            if ((!eligiblePreviewOnly || habit.pending || habit.completed) && (previewLimit === undefined || habits.length < previewLimit)) {
                habits.push(habit);
            }
        }
        cursor = previewLimit !== undefined && rows.length === 100 ? rows.at(-1)?.id : undefined;
    } while (cursor);
    if (eligiblePreviewOnly && habits.length > 1) {
        // Reserve a slot when the alphabetical cap would otherwise hide an entire state.
        if (firstCompleted && !habits.some((habit) => habit.completed)) habits[habits.length - 1] = firstCompleted;
        if (firstPending && !habits.some((habit) => habit.pending)) habits[habits.length - 1] = firstPending;
    }
    return { today, activeCount, scheduledCount, completedCount, pendingCount, habits };
}

export type HabitCalendarData = Awaited<ReturnType<typeof readHabitCalendar>>;
export type TodayHabitsData = Awaited<ReturnType<typeof readTodayHabits>>;
