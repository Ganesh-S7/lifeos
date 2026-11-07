import { handleGoals } from "@/features/goals-habits/server/goal-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request, context: { params: Promise<{ id: string }> }) {
    return handleGoals(request, context.params, "goal");
}

export function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
    return handleGoals(request, context.params, "goal");
}

export function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
    return handleGoals(request, context.params, "goal");
}
