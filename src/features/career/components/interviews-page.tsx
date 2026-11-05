"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { z } from "zod";
import { Button, Card, DatePicker, Input, LoadError, Select, Skeleton } from "@/components/ui";
import { formatDateValue, parseDateValue } from "@/lib/utils/date";
import { careerInterviewsApi, careerInterviewsPath } from "../api/interview-api";
import { useCareerResource } from "../hooks/use-career-request";
import { careerInterviewListSchema } from "../schemas/interview-schema";
import type { CareerInterviewListResponse } from "../server/interview-service";
import { InterviewCard } from "./interview-card";
import { interviewChangeMessages } from "./application-interviews";
import { interviewStatusOptions, interviewTypeOptions, type InterviewChange } from "./interview-form";

const subscribeZone = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverZone = () => "UTC";
const views = [
    ["upcoming", "Upcoming"], ["today", "Today"], ["planned", "Planned"],
    ["completed", "Completed"], ["cancelled", "Cancelled"], ["past", "Past"], ["all", "All interviews"],
] as const;

function route(params: URLSearchParams) {
    return `${careerInterviewsPath}?${params}`;
}

function calendar(value: string | null) {
    return value && z.iso.date().safeParse(value).success ? parseDateValue(value) : null;
}

function InterviewFilters({ query, defaultZone }: { query: string; defaultZone: string }) {
    const id = useId();
    const router = useRouter();
    const params = new URLSearchParams(query);
    const [status, setStatus] = useState(params.get("status") ?? "all");
    const [type, setType] = useState(params.get("interviewType") ?? "all");
    const [from, setFrom] = useState(() => calendar(params.get("from")));
    const [to, setTo] = useState(() => calendar(params.get("to")));
    const [error, setError] = useState("");
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const next = new URLSearchParams(params);
        next.delete("after");
        next.delete("status");
        next.delete("interviewType");
        next.delete("company");
        next.delete("from");
        next.delete("to");
        const company = String(data.get("company") ?? "").trim();
        if (company) next.set("company", company);
        next.set("timeZone", String(data.get("timeZone") ?? "").trim());
        if (status !== "all") { next.set("status", status); next.set("view", "all"); }
        if (type !== "all") next.set("interviewType", type);
        if (from) next.set("from", formatDateValue(from));
        if (to) next.set("to", formatDateValue(to));
        const valid = careerInterviewListSchema.safeParse(Object.fromEntries(next));
        if (!valid.success) {
            setError(valid.error.issues[0]?.message ?? "Check the filters.");
            return;
        }
        setError("");
        router.push(route(next), { scroll: false });
    }
    return <Card className="p-4">
        <form aria-label="Filter interviews" onSubmit={submit} className="space-y-4">
            <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Input name="company" label="Company" defaultValue={params.get("company") ?? ""} placeholder="Search company" maxLength={191} />
                <Select id={`${id}-status`} label="Interview status" options={[{ value: "all", label: "All statuses" }, ...interviewStatusOptions]}
                    value={status} onChange={(value) => setStatus(value ?? "all")} triggerClassName="h-11 sm:h-10" />
                <Select id={`${id}-type`} label="Interview type" options={[{ value: "all", label: "All types" }, ...interviewTypeOptions]}
                    value={type} onChange={(value) => setType(value ?? "all")} triggerClassName="h-11 sm:h-10" />
                <DatePicker id={`${id}-from`} label="From date (inclusive)" value={from} onChange={setFrom} triggerClassName="h-11 sm:h-10" />
                <DatePicker id={`${id}-to`} label="To date (inclusive)" value={to} onChange={setTo} triggerClassName="h-11 sm:h-10" />
                <Input name="timeZone" label="Timezone for Today and date filters" defaultValue={params.get("timeZone") ?? defaultZone} />
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <div className="flex flex-wrap items-center gap-3">
                <Button type="submit">Apply filters</Button>
                <Link href={careerInterviewsPath} className="inline-flex min-h-11 items-center px-2 text-sm text-primary underline">Reset filters</Link>
                {params.has("applicationId") && <p className="text-sm text-text-secondary">Showing one application. Reset filters to see all applications.</p>}
            </div>
        </form>
    </Card>;
}

export function InterviewsPage() {
    const query = useSearchParams().toString();
    const defaultZone = useSyncExternalStore(subscribeZone, browserZone, serverZone);
    const params = new URLSearchParams(query);
    if (!params.has("timeZone")) params.set("timeZone", defaultZone);
    const resource = useCareerResource<CareerInterviewListResponse>(`${careerInterviewsApi}?${params}`);
    const [notice, setNotice] = useState<{ owner: string; message: string }>();
    const view = params.get("view") ?? "upcoming";
    const viewLabel = views.find(([value]) => value === view)?.[1] ?? "Interviews";
    function changed(change: InterviewChange) {
        if (resource.owner) setNotice({ owner: resource.owner, message: interviewChangeMessages[change] });
        resource.reload();
    }
    function pagePath(cursor?: string) {
        const next = new URLSearchParams(params);
        next.delete("after");
        if (cursor) next.set("after", cursor);
        return route(next);
    }
    return <div className="min-w-0 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
                <h1 className="text-2xl font-semibold tracking-tight">Interviews</h1>
                <p className="mt-1 text-sm text-text-secondary">Plan your rounds and keep a record of each conversation.</p>
            </div>
            <Button variant="outline" onClick={resource.reload} disabled={resource.refreshing}>Refresh</Button>
        </header>
        <nav aria-label="Interview views" className="flex flex-wrap gap-2">
            {views.map(([value, label]) => {
                const next = new URLSearchParams(params);
                next.set("view", value);
                next.delete("after");
                next.delete("status");
                return <Link key={value} href={route(next)} scroll={false} aria-current={view === value ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center rounded-md border px-3 text-sm ${view === value ? "border-primary bg-primary-subtle text-primary" : "border-border text-text-secondary"}`}>{label}</Link>;
            })}
        </nav>
        <InterviewFilters key={query + defaultZone} query={query} defaultZone={defaultZone} />
        {notice && notice.owner === resource.owner && <p role="status" className="rounded-xl border border-border bg-surface p-4 text-sm">{notice.message}</p>}
        {resource.refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing interviews…</p>}
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : resource.data ? <>
            <h2 className="text-lg font-semibold">{viewLabel}</h2>
            <p className="text-xs text-text-secondary">Dates and times on each card use that interview’s timezone. Today and date filters use {params.get("timeZone")}.</p>
            {resource.data.interviews.length ? <ul key={resource.owner} className="grid min-w-0 gap-4 lg:grid-cols-2">
                {resource.data.interviews.map((interview) => <li key={interview.id} className="min-w-0">
                    <InterviewCard interview={interview} application={interview.application} disabled={resource.refreshing} onChanged={changed} />
                </li>)}
            </ul> : <Card className="space-y-2 p-5">
                <h3 className="font-semibold">No interviews match this view</h3>
                <p className="text-sm text-text-secondary">Try another view or add an interview round from an application’s details.</p>
            </Card>}
            {(params.has("after") || resource.data.nextCursor) && <nav aria-label="Interview pages" className="flex flex-wrap justify-between gap-3">
                {params.has("after") && <Link href={pagePath()} scroll={false} className="inline-flex min-h-11 items-center text-sm text-primary underline">First page</Link>}
                {resource.data.nextCursor && <Link href={pagePath(resource.data.nextCursor)} scroll={false} className="ml-auto inline-flex min-h-11 items-center text-sm text-primary underline">Next page</Link>}
            </nav>}
        </> : <div role="status" className="space-y-3"><span className="sr-only">Loading interviews…</span>
            <Skeleton className="h-36 rounded-xl" /><Skeleton className="h-36 rounded-xl" /></div>}
    </div>;
}
