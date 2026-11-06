"use client";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { Button, Card, LoadError, Skeleton, Stat } from "@/components/ui";
import { useCareerResource } from "../hooks/use-career-request";
import type { CareerOverview } from "../server/overview-service";
import { ApplicationForm } from "./application-form";
import { ApplicationStatus, applicationStatusOptions } from "./application-status";

const subscribe = () => () => {};
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const utc = () => "UTC";
const link = "inline-flex min-h-11 items-center wrap-break-word text-sm text-primary underline underline-offset-4";
function Section({ title, children }: { title: string; children: ReactNode }) {
    return <Card className="min-w-0 space-y-4 p-4 sm:p-5"><h2 className="font-semibold">{title}</h2>{children}</Card>;
}
export function CareerOverviewPage() {
    const timeZone = useSyncExternalStore(subscribe, zone, utc);
    const resource = useCareerResource<CareerOverview>(`/api/career?timeZone=${encodeURIComponent(timeZone)}`);
    const data = resource.data;
    const instant = (value: string) => new Intl.DateTimeFormat("en-IN", { timeZone, dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
    return <div className="min-w-0 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">Career overview</h1>
            <p className="mt-1 text-sm text-text-secondary">Save opportunities and track your applications.</p></div>
            <Button variant="outline" onClick={resource.reload} disabled={resource.refreshing}>Refresh</Button></header>
        <nav aria-label="Career quick actions" className="flex flex-wrap items-center gap-3">
            <ApplicationForm onSaved={resource.reload} />
            <Link href="/career/applications" className={link}>View Applications</Link>
        </nav>
        {resource.refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing overview…</p>}
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : data ? <>
            <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Total Applications" value={String(data.activeApplicationCount)} description="Excludes archived" compactMobile />
                <Stat label="In Progress" value={String(data.inProgressCount)} description="Applied, Screening, Interview" compactMobile />
                <Stat label="Interviews" value={String(data.statusCounts.INTERVIEW)} description="Applications in Interview stage" compactMobile />
                <Stat label="Offers" value={String(data.offerCount)} description="Current Offer status" compactMobile />
            </div>
            {!data.activeApplicationCount && <Card className="p-4 text-sm text-text-secondary">No active applications yet. Add an application to start tracking your search.</Card>}
            <Section title="Application statuses">
                <ul className="grid min-w-0 gap-2 sm:grid-cols-2">{applicationStatusOptions.map(({ value, label }) => <li key={value}>
                    <Link href={`/career/applications?status=${value}`} aria-label={`${label}: ${data.statusCounts[value]} applications`} className="flex min-h-11 min-w-0 items-center gap-3 rounded-md border border-border p-3 focus-visible:outline-2 focus-visible:outline-primary">
                        <span className="min-w-0 flex-1"><ApplicationStatus status={value} /><span aria-hidden className="mt-2 block h-1 rounded bg-surface-elevated"><span className="block h-1 rounded bg-primary" style={{ width: `${data.activeApplicationCount ? data.statusCounts[value] / data.activeApplicationCount * 100 : 0}%` }} /></span></span>
                        <span className="text-sm tabular-nums">{data.statusCounts[value]}</span>
                    </Link></li>)}</ul>
            </Section>
            <Section title="Recent activity">
                {data.activity.length ? <ol className="space-y-3">{data.activity.map((event) => <li key={event.id} className="min-w-0 border-l border-border pl-3">
                    <Link className={link} href={`/career/applications/${encodeURIComponent(event.application.id)}`}>{event.application.company} · {event.application.role}</Link>
                    <div className="flex flex-wrap items-center gap-2 text-sm">{event.kind === "CREATED" ? "Application created" : <><ApplicationStatus status={event.fromStatus!} /><span>to</span><ApplicationStatus status={event.toStatus!} /></>}</div>
                    <time dateTime={event.at} className="mt-1 block text-xs text-text-secondary">{instant(event.at)}</time>
                </li>)}</ol> : <p className="text-sm text-text-secondary">No recent application activity.</p>}
            </Section>
        </> : <div role="status" className="space-y-4"><span className="sr-only">Loading Career overview…</span><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>}
    </div>;
}
