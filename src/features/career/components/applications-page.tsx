"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button, Card, Input, LoadError, Select, Skeleton } from "@/components/ui";
import {
    careerApplicationPath, careerApplicationsApi, careerApplicationsPath, type CareerApplicationListResponse,
} from "../api/career-api";
import { useCareerResource } from "../hooks/use-career-request";
import { ApplicationForm } from "./application-form";
import { ApplicationList } from "./application-list";
import { applicationStatusOptions } from "./application-status";

const PAGE_SIZE = 20;
const MAX_OFFSET = 999_999;
const sortOptions = [
    { value: "updated-desc", label: "Recently updated" },
    { value: "applied-desc", label: "Applied date, newest first" },
    { value: "applied-asc", label: "Applied date, oldest first" },
    { value: "company-asc", label: "Company, A to Z" },
];
const visibilityOptions = [{ value: "false", label: "Active" }, { value: "true", label: "Archived" }];
const filterFields = [
    { key: "q", label: "Search", placeholder: "Company or job title" },
    { key: "location", label: "Location", placeholder: "e.g. Bengaluru" },
    { key: "workMode", label: "Work mode", placeholder: "e.g. Remote" },
    { key: "employmentType", label: "Employment type", placeholder: "e.g. Full-time" },
] as const;

function listPath(params: URLSearchParams) {
    const query = params.toString();
    return query ? `${careerApplicationsPath}?${query}` : careerApplicationsPath;
}

function ApplicationFilters({ query }: { query: string }) {
    const id = useId();
    const router = useRouter();
    const params = new URLSearchParams(query);
    const [status, setStatus] = useState(params.get("status") ?? "all");
    const [sort, setSort] = useState(params.get("sort") ?? "updated-desc");
    const [archived, setArchived] = useState(params.get("archived") ?? "false");

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const next = new URLSearchParams();
        for (const { key } of filterFields) {
            const value = String(form.get(key) ?? "").trim();
            if (value) next.set(key, value);
        }
        if (status !== "all") next.set("status", status);
        if (sort !== "updated-desc") next.set("sort", sort);
        if (archived === "true") next.set("archived", archived);
        router.push(listPath(next), { scroll: false });
    }

    return (
        <Card className="p-4">
            <form aria-label="Filter applications" onSubmit={submit} onReset={() => {
                setStatus("all");
                setSort("updated-desc");
                setArchived("false");
                if (query) router.push(careerApplicationsPath, { scroll: false });
            }} className="space-y-4">
                <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {filterFields.map(({ key, label, placeholder }) => (
                        <Input key={key} name={key} label={label} placeholder={placeholder} defaultValue={params.get(key) ?? ""} maxLength={191}
                            type={key === "q" ? "search" : "text"} />
                    ))}
                    <Select id={`${id}-status`} label="Status" options={[{ value: "all", label: "All statuses" }, ...applicationStatusOptions]}
                        value={status} onChange={(value) => setStatus(value ?? "all")} triggerClassName="h-11 sm:h-10" />
                    <Select id={`${id}-visibility`} label="Visibility" options={visibilityOptions} value={archived}
                        onChange={(value) => setArchived(value ?? "false")} triggerClassName="h-11 sm:h-10" />
                    <Select id={`${id}-sort`} label="Sort by" options={sortOptions} value={sort}
                        onChange={(value) => setSort(value ?? "updated-desc")} triggerClassName="h-11 sm:h-10" />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit">Apply filters</Button>
                    <Button type="reset" variant="ghost">Reset filters</Button>
                </div>
            </form>
        </Card>
    );
}

export function ApplicationsLoading() {
    return (
        <div role="status" className="space-y-3">
            <span className="sr-only">Loading applications…</span>
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
        </div>
    );
}

export function ApplicationsPage() {
    const router = useRouter();
    const query = useSearchParams().toString();
    const params = new URLSearchParams(query);
    const apiParams = new URLSearchParams(params);
    apiParams.set("limit", String(PAGE_SIZE));
    const resource = useCareerResource<CareerApplicationListResponse>(`${careerApplicationsApi}?${apiParams}`);
    const offset = Number(params.get("offset") ?? 0);
    const archived = params.get("archived") === "true";
    const filtered = offset > 0 || params.has("status") || filterFields.some(({ key }) => params.has(key));

    function pagePath(next: number) {
        const target = new URLSearchParams(params);
        if (next > 0) target.set("offset", String(next));
        else target.delete("offset");
        return listPath(target);
    }

    return (
        <div className="space-y-5 lg:space-y-7">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Applications</h1>
                    <p className="mt-1 text-sm text-text-secondary">Track roles, application details, and follow-ups.</p>
                </div>
                {resource.owner && <ApplicationForm key={resource.owner} onSaved={(application) => router.push(careerApplicationPath(application.id))} />}
            </header>
            <ApplicationFilters key={query} query={query} />
            {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : resource.data ? (
                <>
                    <ApplicationList key={resource.owner} applications={resource.data.applications} archived={archived}
                        filtered={filtered} onChanged={resource.reload} />
                    {(offset > 0 || resource.data.hasMore) && (
                        <nav aria-label="Application pages" className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            {offset > 0 && <Link className="inline-flex min-h-11 items-center px-2 text-primary underline" scroll={false}
                                href={pagePath(Math.max(0, offset - PAGE_SIZE))}>Previous page</Link>}
                            {resource.data.hasMore && offset + PAGE_SIZE <= MAX_OFFSET &&
                                <Link className="ml-auto inline-flex min-h-11 items-center px-2 text-primary underline" scroll={false}
                                    href={pagePath(offset + PAGE_SIZE)}>Next page</Link>}
                        </nav>
                    )}
                </>
            ) : <ApplicationsLoading />}
        </div>
    );
}
