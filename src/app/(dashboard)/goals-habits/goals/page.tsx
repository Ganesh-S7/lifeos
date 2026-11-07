import { Suspense } from "react";
import { GoalsLoading, GoalsPage } from "@/features/goals-habits/components/goals-page";

export default function GoalsRoute() {
    return <Suspense fallback={<GoalsLoading />}><GoalsPage /></Suspense>;
}
