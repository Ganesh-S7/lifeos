import { handleCareerFollowUps } from "@/features/career/server/follow-up-handler";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
    return handleCareerFollowUps(request);
}
