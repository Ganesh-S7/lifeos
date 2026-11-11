"use client";

import Link from "next/link";
import { BriefcaseBusiness, CircleCheck, Flag, HeartPulse, Wallet } from "lucide-react";
import { Card, LoadError, Skeleton, SkeletonRegion } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { activityLink } from "../types/recent-activity";
import { formatActivityDate } from "../utils/activity-date";
import { useDashboardSnapshot } from "./dashboard-history";

const modules = {
    finance: { Icon: Wallet, label: "Finance", tone: "bg-primary-subtle text-primary" },
    health: { Icon: HeartPulse, label: "Health", tone: "bg-danger-subtle text-danger" },
    career: { Icon: BriefcaseBusiness, label: "Career", tone: "bg-warning-subtle text-warning-foreground" },
    goals: { Icon: Flag, label: "Goals", tone: "bg-info-subtle text-info-foreground" },
    habits: { Icon: CircleCheck, label: "Habits", tone: "bg-success-subtle text-success-foreground" },
};

export function RecentActivity() {
    const { summary } = useDashboardSnapshot();
    const section = summary.data?.recentActivity;
    const activities = section?.ok ? section.data : undefined;
    const error = summary.error ?? (section?.ok === false ? section.message : undefined);
    const timeZone = summary.data?.timeZone ?? "UTC";

    return (
        <Card role="region" aria-label="Recent Activity" className="min-w-0" aria-busy={summary.refreshing}>
            <div className="flex items-center justify-between border-b border-border-subtle p-3 md:p-5">
                <div>
                    <h2 className="text-sm font-semibold text-text-primary">Recent Activity</h2>
                    <p className="mt-1 text-xs text-text-secondary">Your latest activity across LifeOS.</p>
                </div>
            </div>

            {!activities || error ? (
                error ? (
                    <LoadError message="Unable to load recent activity. Please try again." onRetry={summary.retry} />
                ) : (
                    <SkeletonRegion label="Loading recent activity" className="space-y-4 p-5">
                        {[0, 1, 2].map((index) => (
                            <div key={index} className="space-y-2">
                                <Skeleton variant="text" className="w-40" />
                                <Skeleton variant="text" className="w-56" />
                            </div>
                        ))}
                    </SkeletonRegion>
                )
            ) : activities.length === 0 ? (
                <p className="p-5 text-sm text-text-secondary">
                    No activity recorded yet.
                </p>
            ) : (
                <ul className="divide-y divide-border-subtle" aria-label="Latest activity across LifeOS">
                    {activities.map((activity) => {
                        const { Icon, label, tone } = modules[activity.module];
                        const href = activityLink(activity);
                        const content = <>
                            <span className={`flex size-8 shrink-0 items-center justify-center rounded-md ${tone}`}>
                                <Icon className="size-4" aria-hidden="true" /><span className="sr-only">{label}</span>
                            </span>
                            <span className="min-w-0">
                                <span className="block wrap-anywhere text-xs font-medium text-text-primary">{activity.title}</span>
                                {activity.description && <span className="mt-0.5 block wrap-anywhere text-[11px] text-text-muted">{activity.description}</span>}
                                {activity.calendarDate && <span className="mt-0.5 block text-[10px] text-text-muted">For <time dateTime={activity.calendarDate}>{formatDateDisplay(activity.calendarDate)}</time></span>}
                            </span>
                            <time dateTime={activity.eventDate} className="col-start-2 text-[10px] text-text-muted sm:col-start-auto sm:whitespace-nowrap">
                                {formatActivityDate(activity.eventDate, timeZone)}
                            </time>
                        </>;
                        const className = "grid min-h-11 min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-3 py-2.5 md:px-5 md:py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]";
                        return <li key={activity.id}>{href ? <Link href={href} className={className + " hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"}>{content}</Link>
                            : <div className={className}>{content}</div>}</li>;
                    })}
                </ul>
            )}
        </Card>
    );
}
