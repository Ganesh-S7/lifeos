import type { ReactNode } from "react";
import { CareerNavigation } from "@/features/career/components/career-navigation";

export default function CareerLayout({ children }: { children: ReactNode }) {
    return <div className="min-w-0 space-y-5"><CareerNavigation />{children}</div>;
}
