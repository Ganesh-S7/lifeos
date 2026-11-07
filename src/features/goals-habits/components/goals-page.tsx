"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId } from "react";
import { Card, LoadError, Select, Skeleton } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { goalPath, goalsApi, goalsPath } from "../api/goals";
import { useGoalResource } from "../hooks/use-goals";
import { goalListSchema } from "../schemas/foundation-schema";
import type { GoalList } from "../server/goal-service";
import { categoryLabel, GoalBadge, GoalProgress, trackingLabels } from "./goal-display";
import { GoalForm } from "./goal-form";

const views = [{ value: "ACTIVE", label: "Active" }, { value: "HISTORY", label: "History" }, { value: "ALL", label: "All" }];
const sorts = [
    { value: "updated-desc", label: "Recently updated" }, { value: "target-asc", label: "Target date" },
    { value: "created-desc", label: "Recently created" }, { value: "title-asc", label: "Alphabetical" },
];
const empty = { ACTIVE: "No active goals.", HISTORY: "No completed or cancelled goals.", ALL: "No goals yet." };
const pageSize = 20;

export function GoalsLoading() {
    return <div role="status" className="space-y-3"><span className="sr-only">Loading goals…</span>
        <Skeleton className="h-20" /><Skeleton className="h-40" />
    </div>;
}

export function GoalsPage() {
    const router = useRouter();
    const search = useSearchParams();
    const id = useId();
    const parsed = goalListSchema.safeParse({ ...Object.fromEntries(search), limit: String(pageSize) });
    const query = parsed.success ? parsed.data : goalListSchema.parse({});
    const apiQuery = new URLSearchParams({
        view: query.view, sort: query.sort, limit: String(pageSize), offset: String(query.offset),
    });
    if (query.status) apiQuery.set("status", query.status);
    const resource = useGoalResource<GoalList>(goalsApi + "?" + apiQuery);
    function url(key: "view" | "sort" | "offset", value: string) {
        const next = new URLSearchParams({ view: query.view, sort: query.sort });
        if (query.status && key !== "view") next.set("status", query.status);
        next.set(key, value);
        return goalsPath + "?" + next;
    }

    return <div className="min-w-0 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
            <div><h1 className="text-2xl font-semibold tracking-tight">Goals</h1>
                <p className="mt-1 text-sm text-text-secondary">Track the outcomes and milestones you’re working toward.</p></div>
            {resource.owner && <GoalForm key={resource.owner} onSaved={(goal) => router.push(goalPath(goal.id))} />}
        </header>
        <div className="grid gap-3 sm:max-w-md sm:grid-cols-2">
            <Select id={id + "-view"} label="View" value={query.view} options={views}
                onChange={(value) => { if (value) router.push(url("view", value), { scroll: false }); }} />
            <Select id={id + "-sort"} label="Sort by" value={query.sort} options={sorts}
                onChange={(value) => { if (value) router.push(url("sort", value), { scroll: false }); }} />
        </div>
        {!parsed.success ? <LoadError message="The goal filters in this URL are invalid." onRetry={() => router.replace(goalsPath)} />
            : resource.error ? <LoadError message={resource.error} onRetry={resource.reload} />
                : !resource.data ? <GoalsLoading /> : <>
                    <Card className="min-w-0">
                        {resource.data.goals.length === 0 ? <p className="p-5 text-sm text-text-secondary">{empty[query.view]}</p>
                            : <ul className="divide-y divide-border">
                                {resource.data.goals.map((goal) => <li key={goal.id}>
                                    <Link href={goalPath(goal.id)} className="grid min-w-0 gap-3 rounded-md p-4 hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-primary sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)] sm:items-center">
                                        <div className="min-w-0 space-y-1">
                                            <p className="wrap-break-word font-semibold">{goal.title}</p>
                                            <p className="text-xs text-text-secondary">{[trackingLabels[goal.trackingType], categoryLabel(goal.category)].filter(Boolean).join(" · ")}</p>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <GoalBadge status={goal.status} />
                                                {goal.targetDate && <span className="text-xs text-text-secondary">Target <time dateTime={goal.targetDate}>{formatDateDisplay(goal.targetDate)}</time></span>}
                                            </div>
                                        </div>
                                        <GoalProgress progress={goal.progress} />
                                    </Link>
                                </li>)}
                            </ul>}
                    </Card>
                    {(query.offset > 0 || resource.data.hasMore) && <nav aria-label="Goal pages" className="flex flex-wrap justify-between gap-2">
                        {query.offset > 0 && <Link href={url("offset", String(Math.max(0, query.offset - pageSize)))} className="inline-flex min-h-11 items-center px-2 text-primary underline">Previous page</Link>}
                        {resource.data.hasMore && query.offset + pageSize <= 999999 && <Link href={url("offset", String(query.offset + pageSize))} className="ml-auto inline-flex min-h-11 items-center px-2 text-primary underline">Next page</Link>}
                    </nav>}
                </>}
    </div>;
}
