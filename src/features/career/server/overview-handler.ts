import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorDiagnostics } from "@/lib/server/error-diagnostics";
import { careerTimeZoneSchema } from "../schemas/career-request-schema";
import { readCareerOverview } from "./overview-service";

export const careerOverviewQuerySchema = z.strictObject({ timeZone: careerTimeZoneSchema });
function json(body: unknown, status = 200) {
    return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export async function handleCareerOverview(request: Request) {
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return json({ error: "UNAUTHORIZED", message: "Sign in to view Career." }, 401);
        const query = careerOverviewQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
        if (!query.success) return json({ error: "INVALID_INPUT", message: "Provide a valid viewer timezone.", details: z.flattenError(query.error) }, 400);
        return json(await readCareerOverview(prisma, session.user.id, query.data.timeZone));
    } catch (error) {
        console.error("[GET /api/career]", errorDiagnostics(error));
        return json({ error: "INTERNAL_SERVER_ERROR", message: "Unable to load Career overview." }, 500);
    }
}
