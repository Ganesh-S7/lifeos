import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateMutationOrigin } from "@/lib/server/request-origin";
import { errorDiagnostics } from "@/lib/server/error-diagnostics";
import { careerInterviewRequestSchema } from "../schemas/career-request-schema";
import {
    careerInterviewDeleteSchema, careerInterviewListSchema, careerInterviewParamsSchema, careerInterviewUpdateSchema,
} from "../schemas/interview-schema";
import { CareerInterviewError, mutateCareerInterview, readCareerInterviews } from "./interview-service";

function json(body: unknown, status = 200) {
    return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function invalid(error: z.ZodError) {
    return json({ error: "INVALID_INPUT", message: "Check the interview details.", details: z.flattenError(error) }, 400);
}

export async function handleCareerInterviews(request: Request, params?: Promise<{ id: string; interviewId?: string }>) {
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return json({ error: "UNAUTHORIZED", message: "Sign in to manage your interviews." }, 401);
        const originError = validateMutationOrigin(request);
        if (originError) return originError;
        const userId = session.user.id;
        if (request.method === "GET") {
            const query = careerInterviewListSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
            if (!query.success) return invalid(query.error);
            return json(await readCareerInterviews(prisma, userId, query.data));
        }
        const path = careerInterviewParamsSchema.safeParse(await params);
        if (!path.success) return invalid(path.error);
        const body: unknown = await request.json().catch(() => null);
        if (request.method === "POST") {
            const input = careerInterviewRequestSchema.safeParse(body);
            if (!input.success) return invalid(input.error);
            return json(await mutateCareerInterview(prisma, userId, path.data.id, { kind: "create", input: input.data }), 201);
        }
        const id = path.data.interviewId;
        if (!id) return json({ error: "INVALID_INPUT", message: "Provide an interview ID." }, 400);
        if (request.method === "DELETE") {
            const input = careerInterviewDeleteSchema.safeParse(body);
            if (!input.success) return invalid(input.error);
            return json(await mutateCareerInterview(prisma, userId, path.data.id, { kind: "delete", id, input: input.data }));
        }
        const input = careerInterviewUpdateSchema.safeParse(body);
        if (!input.success) return invalid(input.error);
        return json(await mutateCareerInterview(prisma, userId, path.data.id, { kind: "update", id, input: input.data }));
    } catch (error) {
        if (error instanceof CareerInterviewError) return json({ error: error.code, message: error.message }, error.status);
        console.error(`[${request.method} /api/career/interviews]`, errorDiagnostics(error));
        return json({ error: "INTERNAL_SERVER_ERROR", message: "Unable to load or save interviews." }, 500);
    }
}
