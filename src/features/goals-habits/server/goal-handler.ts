import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorDiagnostics } from "@/lib/server/error-diagnostics";
import { validateMutationOrigin } from "@/lib/server/request-origin";
import {
    confirmedDeleteSchema, goalCreateSchema, goalListSchema, goalStatusChangeSchema,
    milestoneCreateSchema, milestoneOrderSchema, milestoneUpdateSchema,
} from "../schemas/foundation-schema";
import { changeGoalStatus, changeMilestones, createGoal, deleteGoal, GoalError, listGoals, readGoal, updateGoal } from "./goal-service";

const idSchema = z.string().min(1).max(191);
const goalParams = z.strictObject({ id: idSchema });
const milestoneParams = goalParams.extend({ milestoneId: idSchema });
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

type Params = Promise<{ id: string; milestoneId?: string }>;
type Action = "goal" | "status" | "milestones" | "milestone" | "order";

export async function handleGoals(request: Request, params?: Params, action: Action = "goal") {
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return json({ error: "UNAUTHORIZED", message: "Sign in to manage goals." }, 401);
        const originError = validateMutationOrigin(request);
        if (originError) return originError;
        const userId = session.user.id;
        const method = request.method;
        if (!params && method === "GET") {
            const query = goalListSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
            return json(await listGoals(prisma, userId, query));
        }
        const body: unknown = method === "GET" ? null : await request.json().catch(() => null);
        if (!params) return json({ goal: await createGoal(prisma, userId, goalCreateSchema.parse(body)) }, 201);

        const route = await params;
        const { id } = (action === "milestone" ? milestoneParams : goalParams).parse(route);
        if (action === "status") {
            const { expectedVersion, status } = goalStatusChangeSchema.parse(body);
            return json({ goal: await changeGoalStatus(prisma, userId, id, expectedVersion, status) });
        }
        if (action === "milestones") {
            const { expectedVersion, ...input } = milestoneCreateSchema.parse(body);
            return json({ goal: await changeMilestones(prisma, userId, id, expectedVersion, { action: "add", ...input }) }, 201);
        }
        if (action === "order") {
            const { expectedVersion, milestoneIds } = milestoneOrderSchema.parse(body);
            return json({ goal: await changeMilestones(prisma, userId, id, expectedVersion, { action: "reorder", milestoneIds }) });
        }
        if (action === "milestone") {
            const { milestoneId } = milestoneParams.parse(route);
            if (method === "DELETE") {
                const { expectedVersion } = confirmedDeleteSchema.parse(body);
                return json({ goal: await changeMilestones(prisma, userId, id, expectedVersion, { action: "remove", id: milestoneId }) });
            }
            const { expectedVersion, ...input } = milestoneUpdateSchema.parse(body);
            return json({ goal: await changeMilestones(prisma, userId, id, expectedVersion, { action: "edit", id: milestoneId, ...input }) });
        }
        if (method === "GET") return json({ goal: await readGoal(prisma, userId, id) });
        if (method === "DELETE") {
            const { expectedVersion } = confirmedDeleteSchema.parse(body);
            await deleteGoal(prisma, userId, id, expectedVersion);
            return json({ success: true });
        }
        return json({ goal: await updateGoal(prisma, userId, id, body) });
    } catch (error) {
        if (error instanceof GoalError) return json({ error: error.code, message: error.message }, error.status);
        if (error instanceof z.ZodError) {
            return json({ error: "INVALID_INPUT", message: error.issues[0]?.message ?? "Check the goal details.", details: z.flattenError(error) }, 400);
        }
        console.error("[goals-habits/goals]", errorDiagnostics(error));
        return json({ error: "INTERNAL_SERVER_ERROR", message: "Unable to load or save goals." }, 500);
    }
}
