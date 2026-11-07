import { handleGoals } from "@/features/goals-habits/server/goal-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
    return handleGoals(request);
}

export function POST(request: Request) {
    return handleGoals(request);
}
