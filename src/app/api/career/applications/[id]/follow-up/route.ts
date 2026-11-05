import { handleCareerFollowUps } from "@/features/career/server/follow-up-handler";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function PUT(request: Request, context: Context) {
    return handleCareerFollowUps(request, context.params);
}
export async function DELETE(request: Request, context: Context) {
    return handleCareerFollowUps(request, context.params);
}
