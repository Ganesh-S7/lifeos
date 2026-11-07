import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorDiagnostics } from "@/lib/server/error-diagnostics";
import { validateMutationOrigin } from "@/lib/server/request-origin";
import {
    confirmedDeleteSchema, habitCreateSchema, habitDateQuerySchema, habitLifecycleChangeSchema, habitListSchema, habitUpdateSchema, timeZoneSchema,
} from "../schemas/foundation-schema";
import { viewerCalendarDate } from "../utils/calendar";
import { changeHabitLifecycle, createHabit, deleteHabit, HabitError, listHabits, readHabit, updateHabit } from "./habit-service";

export const habitParams = z.strictObject({ id: z.string().min(1).max(191) });
export const habitJson = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const json = habitJson;

export async function withHabitSession(request: Request, respond: (userId: string) => Promise<Response>) {
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return json({ error: "UNAUTHORIZED", message: "Sign in to manage habits." }, 401);
        const originError = validateMutationOrigin(request);
        if (originError) return originError;
        return await respond(session.user.id);
    } catch (error) {
        if (error instanceof HabitError) return json({ error: error.code, message: error.message }, error.status);
        if (error instanceof z.ZodError) {
            return json({ error: "INVALID_INPUT", message: error.issues[0]?.message ?? "Check the habit details.", details: z.flattenError(error) }, 400);
        }
        console.error("[goals-habits/habits]", errorDiagnostics(error));
        return json({ error: "INTERNAL_SERVER_ERROR", message: "Unable to load or save habits." }, 500);
    }
}

export function handleHabits(request: Request, params?: Promise<{ id: string }>) {
    return withHabitSession(request, async (userId) => {
        const query = Object.fromEntries(new URL(request.url).searchParams);
        const method = request.method;
        const browser = ["sec-fetch-mode", "sec-fetch-site", "origin", "referer"].some((header) => request.headers.has(header));
        // Keep UTC for legacy non-browser reads. Deletion does not resolve an effective date.
        if (method !== "DELETE" && (browser || method !== "GET")) timeZoneSchema.parse(query.timeZone);
        if (!params && method === "GET") {
            const filters = habitListSchema.parse(query);
            return json(await listHabits(prisma, userId, viewerCalendarDate(filters.timeZone), filters));
        }
        const today = viewerCalendarDate(habitDateQuerySchema.parse(query).timeZone);
        const body: unknown = method === "GET" ? null : await request.json().catch(() => null);
        if (!params) return json({ habit: await createHabit(prisma, userId, today, habitCreateSchema.parse(body)) }, 201);
        const { id } = habitParams.parse(await params);
        if (method === "GET") return json({ habit: await readHabit(prisma, userId, id, today) });
        if (method === "PATCH") return json({ habit: await updateHabit(prisma, userId, id, today, habitUpdateSchema.parse(body)) });
        if (method === "PUT") {
            const { action, expectedVersion } = habitLifecycleChangeSchema.parse(body);
            return json({ habit: await changeHabitLifecycle(prisma, userId, id, today, expectedVersion, action) });
        }
        const { expectedVersion } = confirmedDeleteSchema.parse(body);
        await deleteHabit(prisma, userId, id, expectedVersion);
        return json({ success: true });
    });
}
