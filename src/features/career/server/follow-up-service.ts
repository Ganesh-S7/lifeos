import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import type { Prisma, PrismaClient } from "../../../generated/prisma/client";
import { formatUtcDateValue } from "../../../lib/utils/date";
import type { CareerFollowUpClear, CareerFollowUpList, CareerFollowUpSave } from "../schemas/follow-up-schema";
import { followUpToday } from "../utils/follow-up-date";
import { CareerApplicationError } from "./application-service";

const selection = {
    id: true, company: true, role: true, location: true, status: true,
    nextFollowUpOn: true, followUpNote: true, updatedAt: true, archivedAt: true,
} satisfies Prisma.CareerApplicationSelect;

function dto(row: Prisma.CareerApplicationGetPayload<{ select: typeof selection }>) {
    return { ...row, nextFollowUpOn: row.nextFollowUpOn && formatUtcDateValue(row.nextFollowUpOn),
        updatedAt: row.updatedAt.toISOString(), archivedAt: row.archivedAt?.toISOString() ?? null };
}

function conflict() {
    return new CareerApplicationError("CONCURRENT_MODIFICATION", "This application changed. Refresh before updating the follow-up.", 409);
}

export async function mutateCareerFollowUp(client: Pick<PrismaClient, "$transaction">, userId: string, id: string,
    input: CareerFollowUpSave | CareerFollowUpClear) {
    return client.$transaction(async (tx) => {
        const where = { id, userId };
        const existing = await tx.careerApplication.findUnique({ where, select: selection });
        if (!existing) throw new CareerApplicationError("APPLICATION_NOT_FOUND", "Application not found.", 404);
        if (existing.archivedAt) throw new CareerApplicationError("APPLICATION_ARCHIVED", "Restore this application before changing its follow-up.", 409);
        const expected = new Date(input.expectedUpdatedAt);
        const result = await tx.careerApplication.updateMany({
            where: { ...where, archivedAt: null, updatedAt: expected },
            data: {
                // Prisma represents a MySQL DATE as a midnight Date; this is storage encoding, not bucket conversion.
                nextFollowUpOn: "nextFollowUpOn" in input ? new Date(`${input.nextFollowUpOn}T00:00:00.000Z`) : null,
                followUpNote: "nextFollowUpOn" in input ? input.followUpNote ?? null : null,
                updatedAt: new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1)),
            },
        });
        if (result.count !== 1) throw conflict();
        return { application: dto(await tx.careerApplication.findUniqueOrThrow({ where, select: selection })) };
    }, { isolationLevel: "Serializable" }).catch((error: unknown) => {
        if (error instanceof PrismaClientKnownRequestError && ["P2034", "P2025"].includes(error.code)) throw conflict();
        throw error;
    });
}

export async function readCareerFollowUps(client: Pick<PrismaClient, "careerApplication">, userId: string,
    query: CareerFollowUpList, now = new Date()) {
    const today = followUpToday(query.timeZone, now);
    const date = (value: string) => new Date(`${value}T00:00:00.000Z`);
    const filters: Prisma.CareerApplicationWhereInput[] = [{ nextFollowUpOn: { not: null } }];
    if (query.view === "OVERDUE") filters.push({ nextFollowUpOn: { lt: date(today) } });
    if (query.view === "TODAY") filters.push({ nextFollowUpOn: date(today) });
    if (query.view === "UPCOMING") filters.push({ nextFollowUpOn: { gt: date(today) } });
    if (query.after) filters.push({ OR: [
        { nextFollowUpOn: { gt: date(query.after.date) } },
        { nextFollowUpOn: date(query.after.date), id: { gt: query.after.id } },
    ] });
    const rows = await client.careerApplication.findMany({
        where: { userId, archivedAt: null, AND: filters }, select: selection,
        orderBy: [{ nextFollowUpOn: "asc" }, { id: "asc" }], take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return { followUps: page.map(dto), today, timeZone: query.timeZone,
        nextCursor: rows.length > query.limit && last?.nextFollowUpOn
            ? JSON.stringify({ date: formatUtcDateValue(last.nextFollowUpOn), id: last.id }) : null };
}
export type CareerFollowUpDto = ReturnType<typeof dto>;
export type CareerFollowUpListResponse = Awaited<ReturnType<typeof readCareerFollowUps>>;
