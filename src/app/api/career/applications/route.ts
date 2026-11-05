import { handleCareerApplications } from "@/features/career/server/application-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
    return handleCareerApplications(request);
}

export async function POST(request: Request) {
    return handleCareerApplications(request);
}
