import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import type { Prisma, PrismaClient } from "../../../generated/prisma/client";
import type { z } from "zod";
import type { HabitCreate, habitListSchema, habitUpdateSchema } from "../schemas/foundation-schema";
import { calendarDateFromStorage, calendarStorageDate, mondayWeek } from "../utils/calendar";
import { weeklyTargetProgress } from "../utils/habit-progress";
import {
    HabitTimelineConflict, InvalidHabitLifecycle, isPendingWeeklyTarget, planHabitChange, resolveHabitPeriod, weekdaysToMask, type HabitChange,
} from "../utils/habit-periods";
import { ownedVersionWhere } from "../utils/ownership";
import type { HabitConfiguration } from "../utils/domain-types";
import { habitDto, habitPeriodDto } from "./foundation-dto";

type Writer = Pick<PrismaClient, "$transaction">;
type Reader = Pick<PrismaClient, "habit">;
type HabitUpdate = z.output<typeof habitUpdateSchema>;

export class HabitError extends Error {
    readonly code: string;
    readonly status: 400 | 404 | 409;

    constructor(code: string, message: string, status: 400 | 404 | 409) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

export const habitNotFound = () => new HabitError("NOT_FOUND", "Habit not found.", 404);
const unavailableGoal = () => new HabitError("GOAL_NOT_FOUND", "Linked goal not found.", 404);
export const habitConflict = () => new HabitError("CONCURRENT_MODIFICATION", "This habit changed. Refresh it before trying again.", 409);

export function effectiveOn(date: Date): Prisma.HabitPeriodWhereInput {
    return { effectiveFrom: { lte: date }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: date } }] };
}

function summaryInclude(date: Date) {
    return {
        goal: { select: { id: true, title: true, userId: true } },
        periods: {
            where: { OR: [effectiveOn(date), { effectiveFrom: { gt: date }, effectiveTo: null }] },
            orderBy: [{ effectiveFrom: "asc" }, { id: "asc" }], take: 2,
        },
    } satisfies Prisma.HabitInclude;
}

function summary(row: Prisma.HabitGetPayload<{ include: ReturnType<typeof summaryInclude> }>, today: string) {
    const periods = row.periods.map(habitPeriodDto);
    const current = resolveHabitPeriod(periods, today);
    const next = current && periods.find((period) => period.effectiveFrom > today && isPendingWeeklyTarget(current, period, today));
    const linkedGoal = row.goal?.userId === row.userId ? { id: row.goal.id, title: row.goal.title } : null;
    return { ...habitDto(row), goalId: linkedGoal?.id ?? null, linkedGoal, current, pending: next || null };
}

export async function listHabits(client: Reader, userId: string, today: string, query: z.output<typeof habitListSchema>) {
    const day = calendarStorageDate(today);
    const week = mondayWeek(today);
    const rows = await client.habit.findMany({
        where: { userId, periods: query.view === "ALL" ? undefined : { some: { ...effectiveOn(day), lifecycleState: query.view } } },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: query.offset, take: query.limit + 1,
        include: { ...summaryInclude(day), completions: {
            where: { completedOn: { gte: calendarStorageDate(week.start), lte: calendarStorageDate(week.end) } },
            select: { completedOn: true },
        } },
    });
    return { habits: rows.slice(0, query.limit).map((row) => {
        const habit = summary(row, today);
        const target = habit.current?.weeklyTarget;
        const weekly = target ? weeklyTargetProgress(row.completions.map(({ completedOn }) => calendarDateFromStorage(completedOn)), today, target) : null;
        return { ...habit, weekly };
    }), hasMore: rows.length > query.limit };
}

export async function readHabit(client: Reader, userId: string, id: string, today: string) {
    const row = await client.habit.findUnique({ where: { id, userId }, include: summaryInclude(calendarStorageDate(today)) });
    if (!row) throw habitNotFound();
    return summary(row, today);
}

function periodData(period: HabitConfiguration & { effectiveFrom: string; effectiveTo: string | null }) {
    return {
        ...period, selectedWeekdays: weekdaysToMask(period.selectedWeekdays),
        effectiveFrom: calendarStorageDate(period.effectiveFrom),
        effectiveTo: period.effectiveTo === null ? null : calendarStorageDate(period.effectiveTo),
    };
}

async function checkGoal(tx: Prisma.TransactionClient, userId: string, goalId?: string | null) {
    if (goalId && !await tx.goal.findUnique({ where: { id: goalId, userId }, select: { id: true } })) throw unavailableGoal();
}

export async function habitTransaction<T>(client: Writer, run: (tx: Prisma.TransactionClient) => Promise<T>) {
    try {
        return await client.$transaction(run, { isolationLevel: "Serializable" });
    } catch (error) {
        if (error instanceof HabitTimelineConflict) throw new HabitError("HABIT_DATE_CONFLICT", error.message, 409);
        if (error instanceof InvalidHabitLifecycle) throw new HabitError("INVALID_LIFECYCLE", error.message, 400);
        if (error instanceof PrismaClientKnownRequestError && error.code === "P2034") throw habitConflict();
        throw error;
    }
}

export function createHabit(client: Writer, userId: string, today: string, input: HabitCreate) {
    return habitTransaction(client, async (tx) => {
        const { schedule, goalId, ...fields } = input;
        await checkGoal(tx, userId, goalId);
        const row = await tx.habit.create({
            data: { ...fields, userId, goalId, periods: { create: periodData({
                ...schedule, effectiveFrom: today, effectiveTo: null, lifecycleState: "ACTIVE", restoreState: null,
            }) } },
            include: summaryInclude(calendarStorageDate(today)),
        });
        return summary(row, today);
    });
}

function writeHabit<T>(client: Writer, userId: string, id: string, version: number,
    run: (tx: Prisma.TransactionClient) => Promise<T>) {
    return habitTransaction(client, async (tx) => {
        const claimed = await tx.habit.updateMany({ where: ownedVersionWhere(userId, id, version), data: { version: { increment: 1 } } });
        if (claimed.count !== 1) {
            const owned = await tx.habit.findUnique({ where: { id, userId }, select: { id: true } });
            throw owned ? habitConflict() : habitNotFound();
        }
        return run(tx);
    });
}

async function applyChange(tx: Prisma.TransactionClient, habitId: string, today: string, version: number, change: HabitChange) {
    const periods = (await tx.habitPeriod.findMany({ where: { habitId } })).map(habitPeriodDto);
    // The parent claim holds until every period write commits. The plan compares the original version.
    const plan = planHabitChange({ habitId, version, periods }, change, today, version);
    for (const closure of plan.close) {
        const affected = await tx.habitPeriod.updateMany({
            where: { id: closure.id, habitId, effectiveTo: closure.expectedEffectiveTo === null ? null : calendarStorageDate(closure.expectedEffectiveTo) },
            data: { effectiveTo: calendarStorageDate(closure.effectiveTo) },
        });
        if (affected.count !== 1) throw habitConflict();
    }
    if (plan.create.length) {
        await tx.habitPeriod.createMany({ data: plan.create.map((period) => ({ ...periodData(period), habitId })) });
    }
}

export function updateHabit(client: Writer, userId: string, id: string, today: string, input: HabitUpdate) {
    const { expectedVersion, schedule, goalId, ...fields } = input;
    return writeHabit(client, userId, id, expectedVersion, async (tx) => {
        await checkGoal(tx, userId, goalId);
        await tx.habit.update({ where: { id, userId }, data: { ...fields, goalId } });
        if (schedule) await applyChange(tx, id, today, expectedVersion, { action: "SCHEDULE", schedule });
        return readHabit(tx, userId, id, today);
    });
}

export function changeHabitLifecycle(client: Writer, userId: string, id: string, today: string, version: number,
    action: Exclude<HabitChange["action"], "SCHEDULE">) {
    return writeHabit(client, userId, id, version, async (tx) => {
        await applyChange(tx, id, today, version, { action });
        return readHabit(tx, userId, id, today);
    });
}

export function deleteHabit(client: Writer, userId: string, id: string, version: number) {
    return writeHabit(client, userId, id, version, async (tx) => {
        await tx.habit.delete({ where: { id, userId } });
    });
}

export type HabitDetail = Awaited<ReturnType<typeof readHabit>>;
export type HabitList = Awaited<ReturnType<typeof listHabits>>;
