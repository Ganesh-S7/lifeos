import { handleGoals } from "@/features/goals-habits/server/goal-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
    return handleGoals(request, context.params, "status");
}
