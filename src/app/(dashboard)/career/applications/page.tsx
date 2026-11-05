import { Suspense } from "react";
import { ApplicationsLoading, ApplicationsPage } from "@/features/career/components/applications-page";

export default function CareerApplicationsPage() {
    return <Suspense fallback={<ApplicationsLoading />}><ApplicationsPage /></Suspense>;
}
