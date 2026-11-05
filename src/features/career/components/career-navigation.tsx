"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { careerApplicationsPath, careerPipelinePath } from "../api/career-api";
import { careerInterviewsPath } from "../api/interview-api";
import { careerFollowUpsPath } from "../api/follow-up-api";

export function CareerNavigation() {
    const pathname = usePathname();
    return (
        <nav aria-label="Career sections" className="flex flex-wrap gap-2">
            {[
                { href: "/career", label: "Overview" },
                { href: careerApplicationsPath, label: "Applications" },
                { href: careerPipelinePath, label: "Pipeline" },
                { href: careerInterviewsPath, label: "Interviews" },
                { href: careerFollowUpsPath, label: "Follow-ups" },
            ].map(({ href, label }) => {
                const active = pathname === href || (href !== "/career" && pathname.startsWith(`${href}/`));
                return <Link key={href} href={href} aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary ${active ? "border-primary bg-primary-subtle text-primary" : "border-border text-text-secondary hover:bg-surface-hover"}`}>
                    {label}
                </Link>;
            })}
        </nav>
    );
}
