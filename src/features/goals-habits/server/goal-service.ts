import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import type { Prisma, PrismaClient } from "../../../generated/prisma/client";
import type { GoalStatus, GoalTrackingType } from "../../../generated/prisma/enums";
import type { z } from "zod";
import { goalUpdateSchema, validateGoalUpdate, type GoalCreate, type goalListSchema } from "../schemas/foundation-schema";
import { calendarStorageDate } from "../utils/calendar";
import { goalProgress } from "../utils/goal-progress";
import { ownedVersionWhere } from "../utils/ownership";
import { goalDto, goalMilestoneDto } from "./foundation-dto";

export class GoalError extends Error {
    readonly code: string;
    readonly status: 400 | 404 | 409;

    constructor(code: string, message: string, status: 400 | 404 | 409) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

const missing = () => new GoalError("NOT_FOUND", "Goal or milestone not found.", 404);
const conflict = () => new GoalError("CONCURRENT_MODIFICATION", "This goal changed. Refresh it before trying again.", 409);
const milestoneOrder = [{ position: "asc" }, { id: "asc" }] satisfies Prisma.GoalMilestoneOrderByWithRelationInput[];
const include = { milestones: { orderBy: milestoneOrder } } satisfies Prisma.GoalInclude;
export const openGoalStatuses: GoalStatus[] = ["NOT_STARTED", "IN_PROGRESS", "PAUSED"];
const closed: GoalStatus[] = ["COMPLETED", "CANCELLED"];

function detailDto(row: Prisma.GoalGetPayload<{ include: typeof include }>) {
    return { ...goalDto(row), milestones: row.milestones.map(goalMilestoneDto) };
}

type Reader = Pick<PrismaClient, "goal">;
type GoalWriter = Pick<PrismaClient, "$transaction">;

export async function readGoal(client: Reader, userId: string, id: string) {
    const goal = await client.goal.findUnique({ where: { id, userId }, include });
    if (!goal) throw missing();
    return detailDto(goal);
}

const sorts = {
    "updated-desc": [{ updatedAt: "desc" }, { id: "desc" }],
    "target-asc": [{ targetDate: { sort: "asc", nulls: "last" } }, { id: "asc" }],
    "created-desc": [{ createdAt: "desc" }, { id: "desc" }],
    "title-asc": [{ title: "asc" }, { id: "asc" }],
} satisfies Record<string, Prisma.GoalOrderByWithRelationInput[]>;

export async function listGoals(client: Pick<PrismaClient, "goal" | "goalMilestone">, userId: string, query: z.output<typeof goalListSchema>,
    { includeMilestoneCounts = false } = {}) {
    const statuses = query.view === "ACTIVE" ? openGoalStatuses : closed;
    const rows = await client.goal.findMany({
        where: { userId, AND: [
            ...(query.view === "ALL" ? [] : [{ status: { in: statuses } }]),
            ...(query.status ? [{ status: query.status }] : []),
        ] },
        orderBy: sorts[query.sort], skip: query.offset, take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const milestoneGoals = page.filter((goal) => goal.trackingType === "MILESTONE").map(({ id }) => id);
    const grouped = milestoneGoals.length ? await client.goalMilestone.groupBy({
        by: ["goalId", "isCompleted"], where: { goalId: { in: milestoneGoals }, goal: { userId } },
        _count: { _all: true },
    }) : [];
    const counts = new Map<string, { total: number; completed: number }>();
    for (const group of grouped) {
        const count = counts.get(group.goalId) ?? { total: 0, completed: 0 };
        count.total += group._count._all;
        if (group.isCompleted) count.completed += group._count._all;
        counts.set(group.goalId, count);
    }
    return {
        goals: page.map((row) => {
            const goal = goalDto(row);
            return { ...goal, progress: goalProgress(goal, counts.get(row.id)) };
        }),
        hasMore: rows.length > query.limit,
        ...(includeMilestoneCounts ? { milestoneCounts: Object.fromEntries(counts) } : {}),
    };
}

export async function createGoal(client: Reader, userId: string, input: GoalCreate) {
    const { title, description, category, targetDate, trackingType, status } = input;
    return detailDto(await client.goal.create({
        data: {
            userId, title, description, category, trackingType, status,
            targetDate: targetDate ? calendarStorageDate(targetDate) : null,
            ...(input.trackingType === "MEASURABLE" ? {
                currentValue: input.currentValue, targetValue: input.targetValue, unit: input.unit,
            } : {}),
            ...(input.trackingType === "MILESTONE" && input.milestones?.length ? {
                milestones: { create: input.milestones.map((title, position) => ({ title, position })) },
            } : {}),
        },
        include,
    }));
}

async function writeGoal<T>(client: GoalWriter, userId: string, id: string, version: number,
    write: (tx: Prisma.TransactionClient, current: { trackingType: GoalTrackingType; status: GoalStatus }) => Promise<T>) {
    try {
        return await client.$transaction(async (tx) => {
            const goal = await tx.goal.findUnique({ where: { id, userId }, select: { trackingType: true, status: true, version: true } });
            if (!goal) throw missing();
            if (goal.version !== version) throw conflict();
            const claimed = await tx.goal.updateMany({ where: ownedVersionWhere(userId, id, version), data: { version: { increment: 1 } } });
            if (claimed.count !== 1) throw conflict();
            return write(tx, goal);
        }, { isolationLevel: "Serializable" });
    } catch (error) {
        if (error instanceof PrismaClientKnownRequestError && error.code === "P2034") throw conflict();
        throw error;
    }
}

export async function updateGoal(client: GoalWriter, userId: string, id: string, body: unknown) {
    if (body && typeof body === "object" && "trackingType" in body) {
        throw new GoalError("IMMUTABLE_TRACKING_TYPE", "Tracking type cannot change after creation.", 400);
    }
    const input = goalUpdateSchema.parse(body);
    return writeGoal(client, userId, id, input.expectedVersion, async (tx, current) => {
        const { title, category, description, targetDate, currentValue, targetValue, unit } = validateGoalUpdate(current.trackingType, input);
        await tx.goal.update({ where: { id, userId }, data: {
            title, category, description, currentValue, targetValue, unit,
            targetDate: targetDate === undefined ? undefined : targetDate === null ? null : calendarStorageDate(targetDate),
        } });
        return readGoal(tx, userId, id);
    });
}

export function changeGoalStatus(client: GoalWriter, userId: string, id: string, version: number, status: GoalStatus) {
    return writeGoal(client, userId, id, version, async (tx, current) => {
        if (closed.includes(current.status) && openGoalStatuses.includes(status) && status !== "IN_PROGRESS") {
            throw new GoalError("INVALID_REOPEN_STATUS", "Reopening a goal sets it to In Progress.", 400);
        }
        await tx.goal.update({ where: { id, userId }, data: { status } });
        return readGoal(tx, userId, id);
    });
}

export function deleteGoal(client: GoalWriter, userId: string, id: string, version: number) {
    return writeGoal(client, userId, id, version, async (tx) => {
        await tx.goal.delete({ where: { id, userId } });
    });
}

export type MilestoneChange =
    | { action: "add"; title: string; position: number }
    | { action: "edit"; id: string; title?: string; isCompleted?: boolean }
    | { action: "remove"; id: string }
    | { action: "reorder"; milestoneIds: string[] };

export function changeMilestones(client: GoalWriter, userId: string, id: string, version: number, change: MilestoneChange) {
    return writeGoal(client, userId, id, version, async (tx, current) => {
        if (current.trackingType !== "MILESTONE") throw new GoalError("INVALID_GOAL_TYPE", "This goal does not track milestones.", 400);
        if (change.action === "edit") {
            const result = await tx.goalMilestone.updateMany({ where: { id: change.id, goalId: id },
                data: { title: change.title, isCompleted: change.isCompleted } });
            if (result.count !== 1) throw missing();
            return readGoal(tx, userId, id);
        }
        const milestones = await tx.goalMilestone.findMany({ where: { goalId: id }, orderBy: milestoneOrder, select: { id: true } });
        const ids = milestones.map((row) => row.id);
        if (change.action === "add") {
            if (ids.length >= 1000 || change.position > ids.length) throw new GoalError("INVALID_MILESTONE_POSITION", "Choose a valid position within the 1,000 milestone limit.", 400);
            const created = await tx.goalMilestone.create({ data: { goalId: id, title: change.title, position: change.position } });
            ids.splice(change.position, 0, created.id);
        } else if (change.action === "remove") {
            const at = ids.indexOf(change.id);
            if (at < 0) throw missing();
            await tx.goalMilestone.delete({ where: { id: change.id, goalId: id } });
            ids.splice(at, 1);
        } else {
            const known = new Set(ids);
            if (ids.length !== change.milestoneIds.length || new Set(change.milestoneIds).size !== ids.length ||
                change.milestoneIds.some((mid) => !known.has(mid))) {
                throw new GoalError("INVALID_MILESTONE_ORDER", "Provide each milestone of this goal exactly once.", 400);
            }
            ids.splice(0, ids.length, ...change.milestoneIds);
        }
        for (const [position, milestoneId] of ids.entries()) {
            if (milestones[position]?.id === milestoneId && change.action !== "reorder") continue;
            await tx.goalMilestone.update({ where: { id: milestoneId, goalId: id }, data: { position } });
        }
        return readGoal(tx, userId, id);
    });
}

export type GoalDetail = Awaited<ReturnType<typeof readGoal>>;
export type GoalList = Awaited<ReturnType<typeof listGoals>>;
