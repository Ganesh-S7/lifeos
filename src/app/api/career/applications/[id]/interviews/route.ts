import { handleCareerInterviews } from "@/features/career/server/interview-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
    return handleCareerInterviews(request, context.params);
}
