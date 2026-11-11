import type { PrismaClient } from "../../../generated/prisma/client";
import { calendarDateFromStorage } from "../../goals-habits/utils/calendar";
import { getHealthLogSummary } from "../../health/utils/health-formatters";
import { activityDestination, type ActivityModule, type ActivityType, type DashboardActivity } from "../types/recent-activity";
import { latestActivities } from "../utils/activity-date";

export type ActivityClient = Pick<PrismaClient, "financeTransaction" | "healthLog" | "careerApplication" |
    "careerApplicationStatusHistory" | "goal" | "habitCompletion">;

const transactionEvents = {
    income: ["income_recorded", "Income recorded"], expense: ["expense_recorded", "Expense recorded"],
    investment_purchase: ["investment_purchase_recorded", "Investment purchase recorded"],
    investment_sale: ["investment_sale_recorded", "Investment sale recorded"], transfer: ["transfer_recorded", "Transfer recorded"],
} as const;
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const statusLabel = (status: string) => status.toLowerCase().replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());

export async function readRecentActivity(client: ActivityClient, userId: string, timeZone: string, now: Date) {
    const [transactions, logs, applications, statuses, goals, completions] = await Promise.all([
        client.financeTransaction.findMany({
            where: { userId, type: { in: Object.keys(transactionEvents) as (keyof typeof transactionEvents)[] }, recordedAt: { lte: now } },
            select: { id: true, type: true, amount: true, category: true, isUntracked: true, date: true, recordedAt: true },
            orderBy: [{ recordedAt: "desc" }, { id: "desc" }], take: 5,
        }),
        client.healthLog.findMany({ where: { userId, createdAt: { lte: now } },
            select: { id: true, date: true, createdAt: true, updatedAt: true, weightKg: true, steps: true, sleepMinutes: true,
                waterMl: true, caloriesKcal: true, proteinGrams: true, carbsGrams: true, fiberGrams: true },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5,
        }),
        client.careerApplication.findMany({ where: { userId, createdAt: { lte: now } },
            select: { id: true, company: true, role: true, createdAt: true },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5,
        }),
        client.careerApplicationStatusHistory.findMany({
            where: { application: { userId }, changedAt: { lte: now }, fromStatus: { not: null },
                NOT: { fromStatus: { equals: client.careerApplicationStatusHistory.fields.toStatus } } },
            select: { id: true, fromStatus: true, toStatus: true, changedAt: true,
                application: { select: { id: true, company: true, role: true } } },
            orderBy: [{ changedAt: "desc" }, { id: "desc" }], take: 5,
        }),
        client.goal.findMany({ where: { userId, createdAt: { lte: now } }, select: { id: true, title: true, createdAt: true },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5,
        }),
        client.habitCompletion.findMany({ where: { habit: { userId }, createdAt: { lte: now } },
            select: { id: true, completedOn: true, createdAt: true, habit: { select: { id: true, name: true } } },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5,
        }),
    ]);
    const entries: DashboardActivity[] = [];
    function add(module: ActivityModule, activityType: ActivityType, id: string, title: string, description: string,
        eventDate: Date, recordId?: string, calendarDate?: Date) {
        entries.push({ id: `${module}:${id}:${activityType}`, module, activityType, title, description,
            eventDate: eventDate.toISOString(), ...(calendarDate ? { calendarDate: calendarDateFromStorage(calendarDate) } : {}),
            href: activityDestination(module, activityType, recordId) });
    }
    for (const row of transactions) {
        const event = transactionEvents[row.type];
        if (!event) continue;
        const category = row.category || (row.isUntracked ? "Untracked expense" : "");
        const [whole, fraction] = row.amount.toFixed(2).split(".");
        add("finance", event[0], row.id, event[1], [category, `${money.format(BigInt(whole))}.${fraction}`].filter(Boolean).join(" · "), row.recordedAt, undefined, row.date);
    }
    for (const row of logs) {
        const measures = { ...row, date: calendarDateFromStorage(row.date), createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
            weightKg: row.weightKg?.toNumber(), proteinGrams: row.proteinGrams?.toNumber(), carbsGrams: row.carbsGrams?.toNumber(), fiberGrams: row.fiberGrams?.toNumber(),
            steps: row.steps ?? undefined, sleepMinutes: row.sleepMinutes ?? undefined, waterMl: row.waterMl ?? undefined, caloriesKcal: row.caloriesKcal ?? undefined };
        add("health", "health_log_recorded", row.id, "Health log recorded", getHealthLogSummary(measures).join(" · "), row.createdAt, undefined, row.date);
    }
    for (const row of applications) add("career", "application_created", row.id, "Application created", `${row.company} · ${row.role}`, row.createdAt, row.id);
    for (const row of statuses) {
        if (!row.fromStatus || row.fromStatus === row.toStatus) continue;
        add("career", "application_status_changed", row.id, "Application status changed",
            `${row.application.company} · ${row.application.role} · ${statusLabel(row.fromStatus)} → ${statusLabel(row.toStatus)}`, row.changedAt, row.application.id);
    }
    for (const row of goals) add("goals", "goal_created", row.id, "Goal created", row.title, row.createdAt, row.id);
    for (const row of completions) add("habits", "habit_completed", row.id, "Habit completed", row.habit.name, row.createdAt, row.habit.id, row.completedOn);
    return latestActivities(entries, timeZone);
}
