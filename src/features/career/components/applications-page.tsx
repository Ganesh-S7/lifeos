"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LoadError, Skeleton } from "@/components/ui";
import {
    careerApplicationPath, careerApplicationsApi, careerApplicationsPath, type CareerApplicationListResponse,
} from "../api/career-api";
import { useCareerResource } from "../hooks/use-career-request";
import { ApplicationForm } from "./application-form";
import { ApplicationList } from "./application-list";
import { ApplicationFilters } from "./application-filters";

const PAGE_SIZE = 20;
const MAX_OFFSET = 999_999;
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
                    <p className="mt-1 text-sm text-text-secondary">Keep your job opportunities in one place.</p>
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
