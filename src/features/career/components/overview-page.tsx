"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { BriefcaseBusiness, CalendarCheck, Activity, MessageSquare } from "lucide-react";
import { Button, Card, LoadError, Skeleton, Stat } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import type { TrendRange } from "@/lib/utils/trend-range";
import { useCareerResource } from "../hooks/use-career-request";
import type { CareerOverview } from "../server/overview-service";
import { ApplicationForm } from "./application-form";
import { ApplicationStatus } from "./application-status";
import { ApplicationActivity, ApplicationDistribution } from "./overview-charts";

const subscribe = () => () => {};
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const utc = () => "UTC";

export function CareerOverviewPage() {
    const timeZone = useSyncExternalStore(subscribe, zone, utc);
    const [days, setDays] = useState<TrendRange>(30);
    const resource = useCareerResource<CareerOverview>(`/api/career?timeZone=${encodeURIComponent(timeZone)}`);
    const data = resource.data;
    return <div className="min-w-0 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">Career overview</h1>
            <p className="mt-1 text-sm text-text-secondary">Your applications, activity and progress at a glance.</p></div>
            <div role="group" aria-label="Overview actions" className="flex flex-wrap items-center gap-2">
                <ApplicationForm onSaved={resource.reload} />
                <Button className="min-h-11" variant="outline" onClick={resource.reload} disabled={resource.refreshing}>Refresh</Button>
            </div>
        </header>
        {resource.refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing overview…</p>}
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : data ? <>
            <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Application summary">
                <Stat label="Total Tracked" value={String(data.totalTrackedCount)} description="Excludes archived" icon={BriefcaseBusiness} compactMobile className="border-t-2 border-t-primary" />
                <Stat label="Applied Today" value={String(data.appliedTodayCount)} description={formatDateDisplay(data.today)} icon={CalendarCheck} compactMobile className="border-t-2 border-t-info" />
                <Stat label="Active Applications" value={String(data.activeApplicationCount)} description="Not in a closed status" icon={Activity} compactMobile className="border-t-2 border-t-success" />
                <Stat label="Interviews / Response" value={String(data.responseApplicationCount)} description="Applications with a response" icon={MessageSquare} compactMobile className="border-t-2 border-t-warning" />
            </div>
            {!data.totalTrackedCount && <Card className="p-4 text-sm text-text-secondary">No applications tracked yet. Add an application to start tracking your search.</Card>}
            <div className="grid min-w-0 gap-5 lg:grid-cols-2">
                <ApplicationActivity trend={data.trend} days={days} onRangeChange={setDays} />
                <ApplicationDistribution statusCounts={data.statusCounts} total={data.totalTrackedCount} />
            </div>
            <Card className="min-w-0 p-4 sm:p-5">
                <h2 className="text-sm font-semibold">Recent applications</h2>
                <p className="mt-1 text-xs text-text-secondary">Your five most recently updated opportunities.</p>
                {data.recentApplications.length ? <ul className="mt-3 divide-y divide-border">
                    {data.recentApplications.map((application) => <li key={application.id}>
                        <Link href={`/career/applications/${encodeURIComponent(application.id)}`}
                            className="grid min-h-11 min-w-0 gap-2 rounded-md py-3 focus-visible:outline-2 focus-visible:outline-primary hover:bg-surface-hover sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                            <div className="min-w-0"><p className="wrap-break-word text-sm font-semibold">{application.company}</p>
                            <p className="mt-1 wrap-break-word text-xs text-text-secondary">{application.role}</p></div>
                            <div className="flex flex-wrap items-center gap-2"><ApplicationStatus status={application.status} />
                                <span className="text-xs text-text-secondary">{application.appliedOn ? <>Applied <time dateTime={application.appliedOn}>{formatDateDisplay(application.appliedOn)}</time></> : "No applied date"}</span>
                            </div>
                        </Link>
                    </li>)}
                </ul> : <p className="mt-4 text-sm text-text-secondary">No recent applications.</p>}
            </Card>
        </> : <div role="status" className="space-y-4"><span className="sr-only">Loading Career overview…</span><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div>}
    </div>;
}
