import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateMutationOrigin } from "@/lib/server/request-origin";
import { errorDiagnostics } from "@/lib/server/error-diagnostics";
import { careerApplicationParamsSchema } from "../schemas/career-request-schema";
import { careerFollowUpClearSchema, careerFollowUpListSchema, careerFollowUpSaveSchema } from "../schemas/follow-up-schema";
import { CareerApplicationError } from "./application-service";
import { mutateCareerFollowUp, readCareerFollowUps } from "./follow-up-service";

function json(body: unknown, status = 200) {
    return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
function invalid(error: z.ZodError) {
    return json({ error: "INVALID_INPUT", message: "Check the follow-up details.", details: z.flattenError(error) }, 400);
}
export async function handleCareerFollowUps(request: Request, params?: Promise<{ id: string }>) {
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return json({ error: "UNAUTHORIZED", message: "Sign in to manage follow-ups." }, 401);
        const originError = validateMutationOrigin(request);
        if (originError) return originError;
        if (request.method === "GET") {
            const query = careerFollowUpListSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
            if (!query.success) return invalid(query.error);
            return json(await readCareerFollowUps(prisma, session.user.id, query.data));
        }
        const path = careerApplicationParamsSchema.safeParse(await params);
        if (!path.success) return invalid(path.error);
        const schema = request.method === "PUT" ? careerFollowUpSaveSchema : careerFollowUpClearSchema;
        const input = schema.safeParse(await request.json().catch(() => null));
        if (!input.success) return invalid(input.error);
        return json(await mutateCareerFollowUp(prisma, session.user.id, path.data.id, input.data));
    } catch (error) {
        if (error instanceof CareerApplicationError) return json({ error: error.code, message: error.message }, error.status);
        console.error(`[${request.method} /api/career/follow-ups]`, errorDiagnostics(error));
        return json({ error: "INTERNAL_SERVER_ERROR", message: "Unable to load or save follow-ups." }, 500);
    }
}
