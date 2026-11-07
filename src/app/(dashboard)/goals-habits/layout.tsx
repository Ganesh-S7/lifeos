import type { ReactNode } from "react";
import { GoalsHabitsNavigation } from "@/features/goals-habits/components/goals-habits-navigation";

export default function Layout({ children }: { children: ReactNode }) {
    return <div className="min-w-0 space-y-5"><GoalsHabitsNavigation />{children}</div>;
}
