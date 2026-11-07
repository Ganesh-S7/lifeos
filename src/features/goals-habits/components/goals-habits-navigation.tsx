"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isNavigationActive } from "@/lib/navigation";
import { goalsPath } from "../api/goals";
import { habitsPath } from "../api/habits";
import { goalsHabitsPath } from "../api/overview";

const sections = [
    { label: "Overview", href: goalsHabitsPath },
    { label: "Goals", href: goalsPath },
    { label: "Habits", href: habitsPath },
];

export function GoalsHabitsNavigation() {
    const pathname = usePathname();
    return <nav aria-label="Goals & Habits sections" className="flex flex-wrap gap-2">
        {sections.map(({ label, href }) => {
            const active = href === goalsHabitsPath ? pathname.replace(/\/+$/, "") === href : isNavigationActive(pathname, href);
            return <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary ${active ? "border-primary bg-primary-subtle text-primary" : "border-border text-text-secondary hover:bg-surface-hover"}`}>
                {label}
            </Link>;
        })}
    </nav>;
}
