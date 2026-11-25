import { z } from "zod";
import { dashboardWidgetReaders } from "@/features/dashboard/server/dashboard-widgets";
import { financeTrendRanges } from "@/features/dashboard/types/finance-trend";
import { timeZoneSchema } from "@/features/goals-habits/schemas/foundation-schema";
import { viewerCalendarDate } from "@/features/goals-habits/utils/calendar";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorDiagnostics } from "@/lib/server/error-diagnostics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const widgetSchema = z.enum(["finance", "measurements", "financeTrend", "weightTrend", "spending", "recentHealth"]);
const querySchema = z.strictObject({ widget: widgetSchema, timeZone: timeZoneSchema, range: z.enum(financeTrendRanges).optional() })
    .refine(({ widget, range }) => range === undefined || widget === "financeTrend" || widget === "weightTrend");
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
    const now = new Date();
    try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) return json({ error: "UNAUTHORIZED", message: "Sign in to view your dashboard." }, 401);
        const params = new URL(request.url).searchParams;
        const query = querySchema.safeParse(Object.fromEntries(params));
        if (!query.success || params.size !== (query.data.range === undefined ? 2 : 3)) {
            return json({ error: "INVALID_INPUT", message: "Provide one dashboard widget, a valid viewer timezone and a supported chart range if applicable." }, 400);
        }
        const { widget, timeZone, range } = query.data;
        const today = viewerCalendarDate(timeZone, now);
        return json(widget === "financeTrend"
            ? await dashboardWidgetReaders.financeTrend(prisma, session.user.id, today, range)
            : widget === "weightTrend" ? await dashboardWidgetReaders.weightTrend(prisma, session.user.id, today, range)
            : await dashboardWidgetReaders[widget](prisma, session.user.id, today));
    } catch (error) {
        console.error("[GET /api/dashboard/widgets]", errorDiagnostics(error));
        return json({ error: "INTERNAL_SERVER_ERROR", message: "Unable to load this dashboard widget." }, 500);
    }
}
