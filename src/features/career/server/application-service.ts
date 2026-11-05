import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import type { Prisma, PrismaClient } from "../../../generated/prisma/client";
import type { CareerApplicationCreate, CareerApplicationList, CareerStatusChange } from "../schemas/career-request-schema";
import { careerApplicationDetailDto, careerApplicationSummaryDto } from "./career-dto";

const detailRelations = {
    interviews: { orderBy: { roundNumber: "asc" } },
    statusHistory: { orderBy: [{ changedAt: "asc" }, { id: "asc" }] },
} satisfies Prisma.CareerApplicationInclude;

const terminalStatuses = new Set(["ACCEPTED", "REJECTED", "WITHDRAWN"]);

export class CareerApplicationError extends Error {
    readonly code: string;
    readonly status: 404 | 409;

    constructor(code: string, message: string, status: 404 | 409) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

function notFound() {
    return new CareerApplicationError("APPLICATION_NOT_FOUND", "Application not found.", 404);
}

function staleStatus() {
    return new CareerApplicationError("CONCURRENT_MODIFICATION", "The application changed. Refresh and try again.", 409);
}

function calendarDate(value: string | null | undefined) {
    return value == null ? null : new Date(`${value}T00:00:00.000Z`);
}

type ApplicationClient = Pick<PrismaClient, "careerApplication">;

export async function createCareerApplication(client: ApplicationClient, userId: string, input: CareerApplicationCreate) {
    const row = await client.careerApplication.create({
        data: {
            ...input,
            userId,
            appliedOn: calendarDate(input.appliedOn),
            nextFollowUpOn: calendarDate(input.nextFollowUpOn),
            statusHistory: { create: { fromStatus: null, toStatus: input.status } },
        },
        include: detailRelations,
    });
    return careerApplicationDetailDto(row);
}

export async function readCareerApplication(client: ApplicationClient, userId: string, id: string) {
    const row = await client.careerApplication.findUnique({ where: { id, userId }, include: detailRelations });
    if (!row) throw notFound();
    return careerApplicationDetailDto(row);
}

export async function listCareerApplications(client: ApplicationClient, userId: string, query: CareerApplicationList) {
    const rows = await client.careerApplication.findMany({
        where: {
            userId,
            archivedAt: query.archived ? { not: null } : null,
            status: query.status,
        },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        skip: query.offset,
        take: query.limit + 1,
    });
    return {
        applications: rows.slice(0, query.limit).map(careerApplicationSummaryDto),
        hasMore: rows.length > query.limit,
    };
}

export async function setCareerApplicationArchived(client: ApplicationClient, userId: string, id: string, archived: boolean) {
    const result = await client.careerApplication.updateMany({
        where: { id, userId, archivedAt: archived ? null : { not: null } },
        data: { archivedAt: archived ? new Date() : null },
    });
    if (result.count === 0) {
        const existing = await client.careerApplication.findUnique({ where: { id, userId }, select: { id: true } });
        if (!existing) throw notFound();
    }
}

export async function changeCareerApplicationStatus(
    client: Pick<PrismaClient, "$transaction">,
    userId: string,
    id: string,
    input: CareerStatusChange,
) {
    return client.$transaction(async (tx) => {
        const where = { id, userId };
        const existing = await tx.careerApplication.findUnique({ where });
        if (!existing) throw notFound();
        if (existing.statusVersion !== input.expectedStatusVersion) throw staleStatus();
        if (existing.status === input.status) return careerApplicationSummaryDto(existing);
        if (existing.archivedAt) {
            throw new CareerApplicationError("APPLICATION_ARCHIVED", "Restore the application before changing its status.", 409);
        }
        if (terminalStatuses.has(existing.status) && !input.confirmReopen) {
            throw new CareerApplicationError("REOPEN_CONFIRMATION_REQUIRED", "Confirm the change from a closed status.", 409);
        }
        const saved = await tx.careerApplication.update({
            where: { ...where, statusVersion: input.expectedStatusVersion, archivedAt: null },
            data: {
                status: input.status,
                statusVersion: { increment: 1 },
                statusHistory: { create: { fromStatus: existing.status, toStatus: input.status } },
            },
        });
        return careerApplicationSummaryDto(saved);
    }, { isolationLevel: "Serializable" }).catch((error: unknown) => {
        if (error instanceof PrismaClientKnownRequestError && (error.code === "P2034" || error.code === "P2025")) {
            throw staleStatus();
        }
        throw error;
    });
}
