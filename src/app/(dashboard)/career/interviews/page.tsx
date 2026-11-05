import { Suspense } from "react";
import { InterviewsPage } from "@/features/career/components/interviews-page";

export default function CareerInterviewsPage() {
    return <Suspense fallback={<p role="status">Loading interviews…</p>}><InterviewsPage /></Suspense>;
}
