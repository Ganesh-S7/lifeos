import { Suspense } from "react";
import { GoalsHabitsOverviewPage, OverviewLoading } from "@/features/goals-habits/components/overview-page";

export const metadata = { title: "Goals & Habits" };

export default function Page() {
    return <Suspense fallback={<OverviewLoading />}><GoalsHabitsOverviewPage /></Suspense>;
}
