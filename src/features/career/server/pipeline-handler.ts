import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorDiagnostics } from "@/lib/server/error-diagnostics";
import { readCareerPipelinePage } from "./pipeline-service";

const querySchema = z.strictObject({ after: z.string().min(1).max(191).optional() });

function json(body: unknown, status = 200) {
    return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function handleCareerPipeline(request: Request) {
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return json({ error: "UNAUTHORIZED", message: "Sign in to view your pipeline." }, 401);
        const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
        if (!query.success) return json({ error: "INVALID_INPUT", message: "Check the pipeline request.", details: z.flattenError(query.error) }, 400);
        return json(await readCareerPipelinePage(prisma, session.user.id, query.data.after));
    } catch (error) {
        console.error("[GET /api/career/pipeline]", errorDiagnostics(error));
        return json({ error: "INTERNAL_SERVER_ERROR", message: "Unable to load your pipeline." }, 500);
    }
}
