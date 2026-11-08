import type { PrismaClient } from "../../../generated/prisma/client";
import { calendarDateFromStorage, calendarStorageDate } from "../../goals-habits/utils/calendar";

const targetFields = {
    steps: "stepsPerDay",
    sleepMinutes: "sleepMinutesPerDay",
    caloriesKcal: "caloriesKcalPerDay",
    proteinGrams: "proteinGramsPerDay",
    waterMl: "waterMlPerDay",
    weightKg: "weightGoalKg",
    carbsGrams: "carbsGramsPerDay",
    fiberGrams: "fiberGramsPerDay",
} as const;
type Measure = keyof typeof targetFields;
type Target = typeof targetFields[Measure];
const measures = Object.keys(targetFields) as Measure[];
const logSelect = Object.fromEntries(measures.map((key) => [key, true])) as Record<Measure, true>;
const targetSelect = Object.fromEntries(Object.values(targetFields).map((key) => [key, true])) as Record<Target, true>;

export async function readHealthSummary(client: Pick<PrismaClient, "healthLog" | "healthTargets">,
    userId: string, today: string, recentFrom: string) {
    const date = calendarStorageDate(today);
    const [log, configured] = await Promise.all([
        client.healthLog.findUnique({ where: { userId_date: { userId, date } }, select: logSelect }),
        client.healthTargets.findUnique({ where: { userId }, select: targetSelect }),
    ]);

    const todayMeasures: Partial<Record<Measure, number>> = {};
    const targets: Partial<Record<Target, number>> = {};
    for (const key of measures) {
        const value = log?.[key];
        if (value != null) todayMeasures[key] = Number(value);
        const field = targetFields[key];
        const target = configured?.[field];
        if (target != null) targets[field] = Number(target);
    }

    const highlights = measures.flatMap((key) => {
        const value = todayMeasures[key];
        return value === undefined ? [] : [{ key, value, date: today }];
    }).slice(0, 2);

    if (highlights.length < 2) {
        const fallback = (["steps", "sleepMinutes"] as const).filter((key) => todayMeasures[key] === undefined);
        const recent = await Promise.all(fallback.map(async (key) => {
            const reading = await client.healthLog.findFirst({
                where: { userId, date: { gte: calendarStorageDate(recentFrom), lt: date }, [key]: { not: null } },
                orderBy: { date: "desc" },
                select: { date: true, [key]: true },
            });
            const value = reading?.[key];
            return reading && value != null ? { key, value, date: calendarDateFromStorage(reading.date) } : null;
        }));
        highlights.push(...recent.filter((reading) => reading !== null).slice(0, 2 - highlights.length));
    }
    return { hasTodayLog: log !== null, todayMeasures, highlights, targets };
}
