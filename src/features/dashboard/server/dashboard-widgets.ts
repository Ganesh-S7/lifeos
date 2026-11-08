import type { Prisma, PrismaClient } from "../../../generated/prisma/client";
import { formatDateValue } from "../../../lib/utils/date";
import { buildFinanceCashFlowChartData, financeChartMonths } from "../../finance/utils/finance-chart-data";
import { categorySpending } from "../../finance/utils/finance-calculations";
import { cashFlowTransactionTypes } from "../../finance/utils/finance-comparisons";
import { readFinanceSummary } from "../../finance/server/finance-summary";
import { addCalendarDays, calendarDateFromStorage, calendarStorageDate } from "../../goals-habits/utils/calendar";
import type { HealthLog, HealthTargets } from "../../health/types/health";

async function readFinanceTrend(client: Pick<PrismaClient, "financeTransaction">, userId: string, today: string) {
    const [first] = financeChartMonths(today);
    const groups = await client.financeTransaction.groupBy({ by: ["date", "type"], where: {
        userId, type: { in: [...cashFlowTransactionTypes] },
        date: { gte: calendarStorageDate(formatDateValue(first)), lte: calendarStorageDate(today) },
    }, _sum: { amount: true } });
    return buildFinanceCashFlowChartData(groups.map(({ date, type, _sum }) => ({
        date: calendarDateFromStorage(date), type, amount: Number(_sum.amount ?? 0),
    })), today);
}

async function readSpending(client: Pick<PrismaClient, "financeTransaction">, userId: string, today: string) {
    const month = today.slice(0, 7);
    const groups = await client.financeTransaction.groupBy({ by: ["category"], where: {
        userId, type: "expense", date: { gte: calendarStorageDate(`${month}-01`), lte: calendarStorageDate(today) },
    }, _sum: { amount: true }, orderBy: { category: "asc" } });
    return categorySpending(groups.map(({ category, _sum }) => ({
        date: today, type: "expense", category: category ?? undefined, amount: Number(_sum.amount ?? 0),
    })), month);
}

const measurementSelect = {
    id: true, date: true, createdAt: true, updatedAt: true,
    weightKg: true, steps: true, sleepMinutes: true, caloriesKcal: true, proteinGrams: true,
} satisfies Prisma.HealthLogSelect;
const recentSelect = { ...measurementSelect, waterMl: true, carbsGrams: true, fiberGrams: true } satisfies Prisma.HealthLogSelect;

function logDto(row: Prisma.HealthLogGetPayload<{ select: typeof measurementSelect }> &
    Partial<Pick<Prisma.HealthLogGetPayload<{ select: typeof recentSelect }>, "waterMl" | "carbsGrams" | "fiberGrams">>): HealthLog {
    return {
        id: row.id, date: calendarDateFromStorage(row.date), createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
        weightKg: row.weightKg?.toNumber(), steps: row.steps ?? undefined, sleepMinutes: row.sleepMinutes ?? undefined,
        caloriesKcal: row.caloriesKcal ?? undefined, proteinGrams: row.proteinGrams?.toNumber(), waterMl: row.waterMl ?? undefined,
        carbsGrams: row.carbsGrams?.toNumber(), fiberGrams: row.fiberGrams?.toNumber(),
    };
}

async function readMeasurements(client: Pick<PrismaClient, "healthLog" | "healthTargets">, userId: string, today: string) {
    const date = calendarStorageDate(today);
    const fields = ["sleepMinutes", "steps", "caloriesKcal", "proteinGrams"] as const;
    const latest = (field: typeof fields[number] | "weightKg", before?: Date) => client.healthLog.findFirst({
        where: { userId, ...(before && { date: { lt: before } }), [field]: { not: null } },
        orderBy: { date: "desc" }, select: measurementSelect,
    });
    const [log, configured, ...fallback] = await Promise.all([
        client.healthLog.findUnique({ where: { userId_date: { userId, date } }, select: measurementSelect }),
        client.healthTargets.findUnique({ where: { userId }, select: {
            weightGoalKg: true, sleepMinutesPerDay: true, stepsPerDay: true, caloriesKcalPerDay: true, proteinGramsPerDay: true, updatedAt: true,
        } }),
        // The original stats use the latest recorded weight and sleep. The measurements widget also needs older per-field fallbacks.
        latest("weightKg"), latest("sleepMinutes"), ...fields.map((field) => latest(field, date)),
    ]);
    const targets: HealthTargets | null = configured ? {
        weightGoalKg: configured.weightGoalKg?.toNumber(), sleepMinutesPerDay: configured.sleepMinutesPerDay ?? undefined,
        stepsPerDay: configured.stepsPerDay ?? undefined, caloriesKcalPerDay: configured.caloriesKcalPerDay ?? undefined,
        proteinGramsPerDay: configured.proteinGramsPerDay?.toNumber(), updatedAt: configured.updatedAt.toISOString(),
    } : null;
    const rows = [log, ...fallback].filter((row) => row !== null);
    return { logs: Array.from(new Map(rows.map((row) => [row.id, logDto(row)])).values()), targets };
}

async function readWeightTrend(client: Pick<PrismaClient, "healthLog">, userId: string, today: string) {
    const rows = await client.healthLog.findMany({ where: { userId, weightKg: { gt: 0 },
        date: { gte: calendarStorageDate(addCalendarDays(today, -89)), lte: calendarStorageDate(today) } },
    select: { date: true, weightKg: true }, orderBy: { date: "asc" } });
    return rows.map(({ date, weightKg }) => ({ date: calendarDateFromStorage(date), weightKg: Number(weightKg) }));
}

async function readRecentHealth(client: Pick<PrismaClient, "healthLog">, userId: string) {
    const logs = await client.healthLog.findMany({ where: { userId }, select: recentSelect, orderBy: { date: "desc" }, take: 5 });
    return logs.map(logDto);
}

export const dashboardWidgetReaders = {
    finance: readFinanceSummary, measurements: readMeasurements, financeTrend: readFinanceTrend,
    weightTrend: readWeightTrend, spending: readSpending, recentHealth: readRecentHealth,
} satisfies Record<string, (client: PrismaClient, userId: string, today: string) => Promise<unknown>>;

export type DashboardWidgets = { [K in keyof typeof dashboardWidgetReaders]: Awaited<ReturnType<(typeof dashboardWidgetReaders)[K]>> };
