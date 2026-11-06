import type { PrismaClient } from "../../../generated/prisma/client";
import { CareerApplicationStatus } from "../../../generated/prisma/enums";
import { terminalStatuses } from "./application-service";
import { followUpToday } from "../utils/follow-up-date";

const TREND_DAYS = 60;

export async function readCareerOverview(client: Pick<PrismaClient, "careerApplication">,
    userId: string, timeZone: string, now = new Date()) {
    const owned = { userId, archivedAt: null };
    const today = followUpToday(timeZone, now);
    // UTC here encodes a MySQL DATE and performs calendar arithmetic. It does not
    // reinterpret appliedOn as a viewer-local instant or shift its calendar day.
    const end = new Date(`${today}T00:00:00.000Z`);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - TREND_DAYS + 1);
    const [groups, days, recent] = await Promise.all([
        client.careerApplication.groupBy({ by: ["status"], where: owned, _count: { _all: true } }),
        client.careerApplication.groupBy({ by: ["appliedOn"], where: { ...owned, appliedOn: { gte: start, lte: end } },
            _count: { _all: true }, orderBy: { appliedOn: "asc" } }),
        client.careerApplication.findMany({ where: owned,
            select: { id: true, company: true, role: true, status: true, appliedOn: true, updatedAt: true },
            orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 5 }),
    ]);
    const statusCounts = Object.fromEntries(Object.values(CareerApplicationStatus).map((status) => [status, 0])) as Record<CareerApplicationStatus, number>;
    for (const group of groups) statusCounts[group.status] = group._count._all;
    const counts = new Map(days.filter((day) => day.appliedOn !== null)
        .map((day) => [day.appliedOn!.toISOString().slice(0, 10), day._count._all]));
    const trend = Array.from({ length: TREND_DAYS }, (_, index) => {
        const date = new Date(start);
        date.setUTCDate(date.getUTCDate() + index);
        const day = date.toISOString().slice(0, 10);
        return { date: day, count: counts.get(day) ?? 0 };
    });
    return {
        timeZone, today,
        totalTrackedCount: Object.values(statusCounts).reduce((sum, count) => sum + count, 0),
        appliedTodayCount: counts.get(today) ?? 0,
        activeApplicationCount: Object.values(CareerApplicationStatus).filter((status) => !terminalStatuses.has(status))
            .reduce((sum, status) => sum + statusCounts[status], 0),
        responseApplicationCount: statusCounts.SCREENING + statusCounts.INTERVIEW + statusCounts.OFFER + statusCounts.ACCEPTED + statusCounts.REJECTED,
        statusCounts,
        outcomeCounts: { ACCEPTED: statusCounts.ACCEPTED, REJECTED: statusCounts.REJECTED, WITHDRAWN: statusCounts.WITHDRAWN, NO_RESPONSE: statusCounts.NO_RESPONSE },
        trend,
        recentApplications: recent.map(({ appliedOn, updatedAt, ...application }) => ({ ...application,
            appliedOn: appliedOn?.toISOString().slice(0, 10) ?? null, updatedAt: updatedAt.toISOString() })),
    };
}
export type CareerOverview = Awaited<ReturnType<typeof readCareerOverview>>;
