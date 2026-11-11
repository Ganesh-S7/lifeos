import type { PrismaClient } from "../../../generated/prisma/client";
import { errorDiagnostics } from "../../../lib/server/error-diagnostics";
import { readCareerOverview } from "../../career/server/overview-service";
import { readFinanceSummary } from "../../finance/server/finance-summary";
import { readGoalsHabitsOverview } from "../../goals-habits/server/overview-service";
import { addCalendarDays, viewerCalendarDate } from "../../goals-habits/utils/calendar";
import { readHealthSummary } from "../../health/server/health-summary";
import { readRecentActivity, type ActivityClient } from "./recent-activity";

type Section<T> = { ok: true; data: T } | { ok: false; error: "SECTION_UNAVAILABLE"; message: string };
type SummaryClient = Pick<PrismaClient, "$transaction" | "careerApplication" | "financeTransaction" | "healthLog" | "healthTargets"> & ActivityClient;

async function section<T>(name: string, read: () => Promise<T>): Promise<Section<T>> {
    try {
        return { ok: true, data: await read() };
    } catch (error) {
        console.error(`[GET /api/dashboard] ${name}`, errorDiagnostics(error));
        return { ok: false, error: "SECTION_UNAVAILABLE", message: `Unable to load ${name}.` };
    }
}

export async function readDashboardSummary(client: SummaryClient, userId: string, timeZone: string, now: Date) {
    const today = viewerCalendarDate(timeZone, now);
    const [finance, health, career, goalsHabits, recentActivity] = await Promise.all([
        section("Finance", () => readFinanceSummary(client, userId, today)),
        section("Health", () => readHealthSummary(client, userId, today, addCalendarDays(today, -30))),
        section("Career", async () => {
            const overview = await readCareerOverview(client, userId, timeZone, now);
            const from = addCalendarDays(today, -7);
            return {
                activeApplicationCount: overview.activeApplicationCount,
                submittedPreviousSevenDays: overview.trend.reduce((count, day) =>
                    day.date >= from && day.date < today ? count + day.count : count, 0),
                recentApplications: overview.recentApplications.slice(0, 2).map(({ id, company, role, status, updatedAt }) =>
                    ({ id, company, role, status, updatedAt })),
            };
        }),
        section("Goals & Habits", async () => {
            const overview = await readGoalsHabitsOverview(client, userId, today, 7, {
                eligibleHabitPreviewOnly: true, includeGoalMilestoneCounts: true,
            });
            return {
                openGoals: overview.activeGoals.slice(0, 3).map(({
                    id, title, category, status, trackingType, targetDate, currentValue, targetValue, unit, progress,
                }) => ({ id, title, category, status, trackingType, targetDate, currentValue, targetValue, unit, progress,
                    milestones: trackingType === "MILESTONE" ? overview.goalMilestoneCounts?.[id] ?? { completed: 0, total: 0 } : null })),
                todayHabits: {
                    pendingCount: overview.todayHabits.pendingCount,
                    completedCount: overview.todayHabits.completedCount,
                    eligibleCount: overview.todayProgress.eligible,
                    habits: overview.todayHabits.habits,
                },
            };
        }),
        section("Recent Activity", () => readRecentActivity(client, userId, timeZone, now)),
    ]);
    return { today, timeZone, asOf: now.toISOString(), finance, health, career, goalsHabits, recentActivity };
}

export type DashboardSummary = Awaited<ReturnType<typeof readDashboardSummary>>;
