import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import type { Prisma, PrismaClient } from "../../../generated/prisma/client";
import type { CareerInterviewDelete, CareerInterviewList, CareerInterviewRequest, CareerInterviewUpdate } from "../schemas/interview-schema";
import { interviewDayStart, interviewLocalTime, nextInterviewDay } from "../utils/interview-time";
import { careerInterviewDto } from "./career-dto";

export class CareerInterviewError extends Error {
    readonly code: string;
    readonly status: 404 | 409;

    constructor(code: string, message: string, status: 404 | 409) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

type InterviewMutation =
    | { kind: "create"; input: CareerInterviewRequest }
    | { kind: "update"; id: string; input: CareerInterviewUpdate }
    | { kind: "delete"; id: string; input: CareerInterviewDelete };

function conflict() {
    return new CareerInterviewError("CONCURRENT_MODIFICATION", "This interview changed. Refresh and try again.", 409);
}

function missing() {
    return new CareerInterviewError("INTERVIEW_NOT_FOUND", "Application or interview not found.", 404);
}

function interviewFields(input: CareerInterviewRequest) {
    return {
        roundNumber: input.roundNumber, title: input.title, interviewType: input.interviewType,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
        timeZone: input.timeZone ?? null,
        interviewerName: input.interviewerName ?? null, meetingUrl: input.meetingUrl ?? null,
        status: input.status, preparationNotes: input.preparationNotes ?? null,
        questionsAsked: input.questionsAsked ?? null, feedback: input.feedback ?? null,
    };
}

export async function mutateCareerInterview(
    client: Pick<PrismaClient, "$transaction">,
    userId: string,
    applicationId: string,
    mutation: InterviewMutation,
) {
    return client.$transaction(async (tx) => {
        const application = await tx.careerApplication.findUnique({ where: { id: applicationId, userId } });
        if (!application) throw missing();
        const where = { applicationId, application: { userId } };
        const existing = mutation.kind === "create" ? null :
            await tx.careerInterview.findFirst({ where: { ...where, id: mutation.id } });
        if (mutation.kind !== "create" && !existing) throw missing();
        if (application.archivedAt) {
            throw new CareerInterviewError("APPLICATION_ARCHIVED", "Restore this application before changing interviews.", 409);
        }
        if (mutation.kind === "create") {
            const interview = await tx.careerInterview.create({
                data: { applicationId, ...interviewFields(mutation.input) },
            });
            return { interview: careerInterviewDto(interview) };
        }
        if (!existing) throw missing();
        if (existing.updatedAt.toISOString() !== mutation.input.expectedUpdatedAt) throw conflict();
        const guarded = { ...where, id: mutation.id, updatedAt: existing.updatedAt };
        if (mutation.kind === "delete") {
            if (existing.status !== "PLANNED") {
                throw new CareerInterviewError("INTERVIEW_PRESERVED", "Only an erroneous planned round can be removed. Keep completed history and cancel other rounds.", 409);
            }
            const result = await tx.careerInterview.deleteMany({ where: { ...guarded, status: "PLANNED" } });
            if (result.count !== 1) throw conflict();
            return { success: true };
        }
        if (existing.status === "COMPLETED" && mutation.input.status !== "COMPLETED") {
            throw new CareerInterviewError("INTERVIEW_COMPLETED", "Keep the completed status. You can still edit the notes and feedback.", 409);
        }
        const result = await tx.careerInterview.updateMany({
            where: guarded,
            data: {
                ...interviewFields(mutation.input),
                updatedAt: new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1)),
            },
        });
        if (result.count !== 1) throw conflict();
        const interview = await tx.careerInterview.findFirstOrThrow({ where: { ...where, id: mutation.id } });
        return { interview: careerInterviewDto(interview) };
    }, { isolationLevel: "Serializable" }).catch((error: unknown) => {
        if (error instanceof PrismaClientKnownRequestError) {
            if (error.code === "P2002") throw new CareerInterviewError("DUPLICATE_ROUND", "This application already has that round number.", 409);
            if (error.code === "P2034" || error.code === "P2025") throw conflict();
        }
        throw error;
    });
}

export async function readCareerInterviews(
    client: Pick<PrismaClient, "careerInterview">,
    userId: string,
    query: CareerInterviewList,
    now = new Date(),
) {
    const filters: Prisma.CareerInterviewWhereInput[] = [];
    const today = interviewLocalTime(now, query.timeZone).slice(0, 10);
    if (query.view === "completed") filters.push({ status: "COMPLETED" });
    if (query.view === "cancelled") filters.push({ status: "CANCELLED" });
    if (query.view === "planned") filters.push({ status: "PLANNED" });
    if (["today", "upcoming", "past"].includes(query.view)) filters.push({ status: { in: ["PLANNED", "SCHEDULED"] } });
    if (query.view === "today") filters.push({ scheduledAt: {
        gte: interviewDayStart(today, query.timeZone), lt: interviewDayStart(nextInterviewDay(today), query.timeZone),
    } });
    if (query.view === "upcoming") filters.push({ scheduledAt: { gte: now } });
    if (query.view === "past") filters.push({ scheduledAt: { lt: now } });
    if (query.from) filters.push({ scheduledAt: { gte: interviewDayStart(query.from, query.timeZone) } });
    if (query.to) filters.push({ scheduledAt: { lt: interviewDayStart(nextInterviewDay(query.to), query.timeZone) } });
    if (query.after) {
        const { id, scheduledAt } = query.after;
        filters.push(scheduledAt === null ? { scheduledAt: null, id: { gt: id } } : { OR: [
            { scheduledAt: { gt: new Date(scheduledAt) } },
            { scheduledAt: new Date(scheduledAt), id: { gt: id } },
            { scheduledAt: null },
        ] });
    }
    const rows = await client.careerInterview.findMany({
        where: {
            application: { userId, company: query.company ? { contains: query.company.replace(/[\\%_]/g, "\\$&") } : undefined },
            applicationId: query.applicationId, status: query.status, interviewType: query.interviewType,
            AND: filters,
        },
        include: { application: { select: { id: true, company: true, role: true, archivedAt: true } } },
        orderBy: [{ scheduledAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
        take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
        interviews: page.map(({ application, ...row }) => ({
            ...careerInterviewDto(row),
            application: { ...application, archivedAt: application.archivedAt?.toISOString() ?? null },
        })),
        nextCursor: rows.length > query.limit && last ? JSON.stringify({ scheduledAt: last.scheduledAt?.toISOString() ?? null, id: last.id }) : null,
    };
}

export type CareerInterviewListResponse = Awaited<ReturnType<typeof readCareerInterviews>>;
