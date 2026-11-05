import type { PrismaClient } from "../../../generated/prisma/client";
import { CareerApplicationStatus } from "../../../generated/prisma/enums";
import { careerInterviewDto } from "./career-dto";
import { readCareerFollowUps } from "./follow-up-service";
import { followUpToday } from "../utils/follow-up-date";
import { interviewLocalTime } from "../utils/interview-time";

export async function readCareerOverview(client: Pick<PrismaClient, "careerApplication" | "careerInterview" | "careerApplicationStatusHistory">,
    userId: string, timeZone: string, now = new Date()) {
    const owned = { userId, archivedAt: null };
    const parent = { application: owned };
    const scheduled = { ...parent, status: "SCHEDULED" as const, scheduledAt: { gte: now } };
    const application = { select: { id: true, company: true, role: true } };
    const today = followUpToday(timeZone, now);
    // This midnight is Prisma's DATE encoding, not an instant used to bucket dates.
    const day = new Date(`${today}T00:00:00.000Z`);
    const [groups, interviewCount, interviews, creations, transitions, followUps] = await Promise.all([
        client.careerApplication.groupBy({ by: ["status"], where: owned, _count: { _all: true } }),
        client.careerInterview.count({ where: scheduled }),
        client.careerInterview.findMany({ where: scheduled, include: { application }, orderBy: [{ scheduledAt: "asc" }, { id: "asc" }], take: 5 }),
        client.careerApplication.findMany({ where: owned, select: { id: true, company: true, role: true, createdAt: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 5 }),
        client.careerApplicationStatusHistory.findMany({ where: { ...parent, fromStatus: { not: null } }, include: { application }, orderBy: [{ changedAt: "desc" }, { id: "desc" }], take: 5 }),
        Promise.all((["OVERDUE", "TODAY", "UPCOMING"] as const).map(async (view) => {
            const [count, page] = await Promise.all([
                client.careerApplication.count({ where: { ...owned, nextFollowUpOn: view === "TODAY" ? day : view === "OVERDUE" ? { lt: day } : { gt: day } } }),
                readCareerFollowUps(client, userId, { view, timeZone, limit: 5 }, now),
            ]);
            return { view, count, applications: page.followUps };
        })),
    ]);
    const statusCounts = Object.fromEntries(Object.values(CareerApplicationStatus).map((status) => [status, 0])) as Record<CareerApplicationStatus, number>;
    for (const group of groups) statusCounts[group.status] = group._count._all;
    const activity = [
        ...creations.map(({ createdAt, ...application }) => ({ id: `created-${application.id}`, kind: "CREATED" as const, at: createdAt.toISOString(), application, fromStatus: null, toStatus: null })),
        ...transitions.map((row) => ({ id: `status-${row.id}`, kind: "STATUS_CHANGED" as const, at: row.changedAt.toISOString(), application: row.application, fromStatus: row.fromStatus, toStatus: row.toStatus })),
    ].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)).slice(0, 10);
    return { timeZone, today, activeApplicationCount: Object.values(statusCounts).reduce((sum, value) => sum + value, 0), statusCounts,
        inProgressCount: statusCounts.APPLIED + statusCounts.SCREENING + statusCounts.INTERVIEW,
        offerCount: statusCounts.OFFER, upcomingInterviewCount: interviewCount,
        interviews: interviews.map(({ application, ...row }) => ({ ...careerInterviewDto(row), application,
            viewerDate: interviewLocalTime(row.scheduledAt!, timeZone).slice(0, 10) })), followUps, activity };
}
export type CareerOverview = Awaited<ReturnType<typeof readCareerOverview>>;
