import { z } from "zod";
import { readDashboardSummary } from "@/features/dashboard/server/dashboard-summary";
import { timeZoneSchema } from "@/features/goals-habits/schemas/foundation-schema";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorDiagnostics } from "@/lib/server/error-diagnostics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z.strictObject({ timeZone: timeZoneSchema });

function json(body: unknown, status = 200) {
    return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
    const now = new Date();
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return json({ error: "UNAUTHORIZED", message: "Sign in to view your dashboard." }, 401);

        const params = new URL(request.url).searchParams;
        const query = querySchema.safeParse(Object.fromEntries(params));
        if (!query.success || params.getAll("timeZone").length !== 1) {
            return json({ error: "INVALID_INPUT", message: "Provide one valid viewer timezone." }, 400);
        }
        return json(await readDashboardSummary(prisma, session.user.id, query.data.timeZone, now));
    } catch (error) {
        console.error("[GET /api/dashboard]", errorDiagnostics(error));
        return json({ error: "INTERNAL_SERVER_ERROR", message: "Unable to load your dashboard." }, 500);
    }
}
