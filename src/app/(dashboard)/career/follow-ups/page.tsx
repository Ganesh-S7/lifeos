import { Suspense } from "react";
import { FollowUpsPage } from "@/features/career/components/follow-ups-page";

export default function CareerFollowUpsPage() {
    return <Suspense fallback={<p role="status">Loading follow-ups…</p>}><FollowUpsPage /></Suspense>;
}
