import { handleCareerPipeline } from "@/features/career/server/pipeline-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
    return handleCareerPipeline(request);
}
