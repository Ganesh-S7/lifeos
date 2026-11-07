import { handleGoals } from "@/features/goals-habits/server/goal-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function PATCH(request: Request, context: { params: Promise<{ id: string; milestoneId: string }> }) {
    return handleGoals(request, context.params, "milestone");
}

export function DELETE(request: Request, context: { params: Promise<{ id: string; milestoneId: string }> }) {
    return handleGoals(request, context.params, "milestone");
}
