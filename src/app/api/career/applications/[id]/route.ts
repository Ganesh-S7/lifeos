import { handleCareerApplications } from "@/features/career/server/application-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
    return handleCareerApplications(request, context.params);
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
    return handleCareerApplications(request, context.params);
}
