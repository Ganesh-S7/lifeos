"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Badge, Button, Card, Input, LoadError, Skeleton } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { careerApplicationsPath } from "../api/career-api";
import { careerFollowUpsApi, careerFollowUpsPath } from "../api/follow-up-api";
import { useCareerResource } from "../hooks/use-career-request";
import { careerFollowUpListSchema } from "../schemas/follow-up-schema";
import type { CareerFollowUpListResponse } from "../server/follow-up-service";
import { followUpBucket } from "../utils/follow-up-date";
import { ApplicationStatus } from "./application-status";
import { FollowUpActions, followUpMessages, type FollowUpChange } from "./application-follow-up";

const subscribeZone = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverZone = () => "UTC";
const views = [["OVERDUE", "Overdue"], ["TODAY", "Due Today"], ["UPCOMING", "Upcoming"], ["ALL", "All"]] as const;
const path = (params: URLSearchParams) => `${careerFollowUpsPath}?${params}`;

function TimeZoneFilter({ query, zone }: { query: string; zone: string }) {
    const router = useRouter();
    const [error, setError] = useState("");
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const next = new URLSearchParams(query);
        next.set("timeZone", String(new FormData(event.currentTarget).get("timeZone") ?? "").trim());
        next.delete("after");
        if (!careerFollowUpListSchema.safeParse(Object.fromEntries(next)).success) { setError("Provide a valid IANA timezone."); return; }
        setError(""); router.push(path(next), { scroll: false });
    }
    return <form onSubmit={submit} aria-label="Follow-up timezone" className="flex min-w-0 flex-wrap items-end gap-3">
        <Input name="timeZone" label="Timezone for today's date" defaultValue={zone} />
        <Button type="submit" variant="outline">Apply timezone</Button>
        {error && <p role="alert" className="w-full text-sm text-danger">{error}</p>}
    </form>;
}

export function FollowUpsPage() {
    const query = useSearchParams().toString();
    const zone = useSyncExternalStore(subscribeZone, browserZone, serverZone);
    const params = new URLSearchParams(query);
    if (!params.has("timeZone")) params.set("timeZone", zone);
    const resource = useCareerResource<CareerFollowUpListResponse>(`${careerFollowUpsApi}?${params}`);
    const [notice, setNotice] = useState<{ owner: string; message: string }>();
    const view = params.get("view") ?? "ALL";
    function changed(change: FollowUpChange) {
        if (resource.owner) setNotice({ owner: resource.owner, message: followUpMessages[change] });
        resource.reload();
    }
    function page(cursor?: string) {
        const next = new URLSearchParams(params); next.delete("after");
        if (cursor) next.set("after", cursor);
        return path(next);
    }
    return <div className="min-w-0 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
            <div><h1 className="text-2xl font-semibold tracking-tight">Follow-ups</h1>
                <p className="mt-1 text-sm text-text-secondary">Keep track of your next conversation. Schedule follow-ups from application details.</p></div>
            <Button variant="outline" disabled={resource.refreshing} onClick={resource.reload}>Refresh</Button>
        </header>
        <nav aria-label="Follow-up views" className="flex flex-wrap gap-2">
            {views.map(([value, label]) => {
                const next = new URLSearchParams(params); next.set("view", value); next.delete("after");
                return <Link key={value} href={path(next)} scroll={false} aria-current={view === value ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center rounded-md border px-3 text-sm ${view === value ? "border-primary bg-primary-subtle text-primary" : "border-border text-text-secondary"}`}>{label}</Link>;
            })}
        </nav>
        <TimeZoneFilter key={query + zone} query={params.toString()} zone={params.get("timeZone")!} />
        {notice?.owner === resource.owner && <p role="status" className="rounded-xl border border-border bg-surface p-4 text-sm">{notice?.message}</p>}
        {resource.refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing follow-ups…</p>}
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : resource.data ? <>
            <p className="text-xs text-text-secondary">Today is {formatDateDisplay(resource.data.today)} in {resource.data.timeZone}. Only pending follow-ups on active applications appear here.</p>
            {resource.data.followUps.length ? <ul key={resource.owner} className="grid min-w-0 gap-4 lg:grid-cols-2">
                {resource.data.followUps.map((application) => <li key={application.id} className="min-w-0"><Card className="min-w-0 space-y-3 p-4 sm:p-5">
                    <h2 className="wrap-break-word font-semibold">{application.company}</h2>
                    <Link href={`${careerApplicationsPath}/${encodeURIComponent(application.id)}#follow-up`} className="inline-flex min-h-11 items-center wrap-break-word text-sm text-primary underline">{application.role}</Link>
                    {application.location && <p className="wrap-break-word text-sm text-text-secondary">{application.location}</p>}
                    <div className="flex flex-wrap gap-2"><ApplicationStatus status={application.status} />
                        <Badge>{views.find(([value]) => value === followUpBucket(application.nextFollowUpOn!, resource.data!.today))?.[1]}</Badge></div>
                    <time dateTime={application.nextFollowUpOn!} className="block text-sm font-medium">{formatDateDisplay(application.nextFollowUpOn!)}</time>
                    {application.followUpNote && <p className="wrap-break-word whitespace-pre-wrap text-sm">{application.followUpNote}</p>}
                    <FollowUpActions application={application} disabled={resource.refreshing} onChanged={changed} />
                </Card></li>)}
            </ul> : <Card className="space-y-2 p-5"><h2 className="font-semibold">No pending follow-ups in this view</h2>
                <p className="text-sm text-text-secondary">Try another view or schedule a follow-up from an application.</p>
                <Link href={careerApplicationsPath} className="inline-flex min-h-11 items-center text-sm text-primary underline">View applications</Link></Card>}
            {(params.has("after") || resource.data.nextCursor) && <nav aria-label="Follow-up pages" className="flex flex-wrap justify-between gap-3">
                {params.has("after") && <Link href={page()} scroll={false} className="inline-flex min-h-11 items-center text-sm text-primary underline">First page</Link>}
                {resource.data.nextCursor && <Link href={page(resource.data.nextCursor)} scroll={false} className="ml-auto inline-flex min-h-11 items-center text-sm text-primary underline">Next page</Link>}
            </nav>}
        </> : <div role="status" className="space-y-3"><span className="sr-only">Loading follow-ups…</span><Skeleton className="h-36 rounded-xl" /><Skeleton className="h-36 rounded-xl" /></div>}
    </div>;
}
