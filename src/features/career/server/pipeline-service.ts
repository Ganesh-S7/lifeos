import type { PrismaClient } from "../../../generated/prisma/client";
import { careerApplicationSummaryDto } from "./career-dto";

// Stable ID ordering keeps later pages independent of status and updatedAt changes.
export async function readCareerPipelinePage(
    client: Pick<PrismaClient, "careerApplication">,
    userId: string,
    after?: string,
) {
    const rows = await client.careerApplication.findMany({
        where: { userId, archivedAt: null, ...(after ? { id: { gt: after } } : {}) },
        orderBy: { id: "asc" },
        take: 101,
    });
    const applications = rows.slice(0, 100);
    return {
        applications: applications.map(careerApplicationSummaryDto),
        nextCursor: rows.length > 100 ? applications.at(-1)!.id : null,
    };
}
