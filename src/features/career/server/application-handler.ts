import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorDiagnostics } from "@/lib/server/error-diagnostics";
import { validateMutationOrigin } from "@/lib/server/request-origin";
import { z } from "zod";
import {
    careerApplicationCreateSchema,
    careerApplicationArchiveSchema,
    careerApplicationListSchema,
    careerApplicationParamsSchema,
    careerApplicationUpdateSchema,
    careerStatusChangeSchema,
} from "../schemas/career-request-schema";
import {
    CareerApplicationError,
    createCareerApplication,
    listCareerApplications,
    readCareerApplication,
    setCareerApplicationArchived,
    updateCareerApplication,
    changeCareerApplicationStatus,
} from "./application-service";

function json(body: unknown, status = 200) {
    return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function invalidInput(error: z.ZodError) {
    return json({
        error: "INVALID_INPUT",
        message: "Check the application request details.",
        details: z.flattenError(error),
    }, 400);
}

export async function handleCareerApplications(request: Request, params?: Promise<{ id: string }>, action: "metadata" | "archive" | "status" = "metadata") {
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return json({ error: "UNAUTHORIZED", message: "Sign in to access your applications." }, 401);
        const userId = session.user.id;
        const originError = validateMutationOrigin(request);
        if (originError) return originError;

        if (params) {
            const parsed = careerApplicationParamsSchema.safeParse(await params);
            if (!parsed.success) return invalidInput(parsed.error);
            const { id } = parsed.data;
            if (request.method === "GET") return json({ application: await readCareerApplication(prisma, userId, id) });

            const body: unknown = await request.json().catch(() => null);
            if (action === "status") {
                const input = careerStatusChangeSchema.safeParse(body);
                if (!input.success) return invalidInput(input.error);
                return json({ application: await changeCareerApplicationStatus(prisma, userId, id, input.data) });
            }
            if (action === "archive") {
                const input = careerApplicationArchiveSchema.safeParse(body);
                if (!input.success) return invalidInput(input.error);
                await setCareerApplicationArchived(prisma, userId, id, input.data.archived);
                return json({ success: true });
            }
            const input = careerApplicationUpdateSchema.safeParse(body);
            if (!input.success) return invalidInput(input.error);
            return json({ application: await updateCareerApplication(prisma, userId, id, input.data) });
        }
        if (request.method === "POST") {
            const parsed = careerApplicationCreateSchema.safeParse(await request.json().catch(() => null));
            if (!parsed.success) return invalidInput(parsed.error);
            return json({ application: await createCareerApplication(prisma, userId, parsed.data) }, 201);
        }
        const parsed = careerApplicationListSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
        if (!parsed.success) return invalidInput(parsed.error);
        return json(await listCareerApplications(prisma, userId, parsed.data));
    } catch (error) {
        if (error instanceof CareerApplicationError) {
            return json({ error: error.code, message: error.message }, error.status);
        }
        console.error(`[${request.method} /api/career/applications]`, errorDiagnostics(error));
        return json({ error: "INTERNAL_SERVER_ERROR", message: "Unable to load or save applications." }, 500);
    }
}
