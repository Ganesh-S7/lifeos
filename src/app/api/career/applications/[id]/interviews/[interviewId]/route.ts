import { handleCareerInterviews } from "@/features/career/server/interview-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface InterviewContext {
    params: Promise<{ id: string; interviewId: string }>;
}

export async function PUT(request: Request, context: InterviewContext) {
    return handleCareerInterviews(request, context.params);
}

export async function DELETE(request: Request, context: InterviewContext) {
    return handleCareerInterviews(request, context.params);
}
