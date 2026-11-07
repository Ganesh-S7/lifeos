import { Suspense } from "react";
import { HabitsLoading } from "@/features/goals-habits/components/habit-display";
import { HabitsPage } from "@/features/goals-habits/components/habits-page";

export const metadata = { title: "Habits" };

export default function Page() {
    return <Suspense fallback={<HabitsLoading />}><HabitsPage /></Suspense>;
}
