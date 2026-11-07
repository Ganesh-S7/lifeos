"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId } from "react";
import { Card, LoadError, Select, Skeleton } from "@/components/ui";
import { goalPath, goalsApi, goalsPath } from "../api/goals";
import { useGoalResource } from "../hooks/use-goals";
import { goalListSchema } from "../schemas/foundation-schema";
import type { GoalList } from "../server/goal-service";
import { GoalBadge, statusLabels } from "./goal-display";
import { GoalCard } from "./goal-card";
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
        <header className="flex flex-wrap items-start justify-between gap-3 py-1">
            <div><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Goals</h1>
                <p className="mt-1 text-sm text-text-secondary">Plan meaningful outcomes and keep track of your progress.</p></div>
            {resource.owner && <GoalForm key={resource.owner} onSaved={(goal) => router.push(goalPath(goal.id))} />}
        </header>
        <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-surface-subtle/50 p-2">
            <nav aria-label="Goal views" className="flex flex-wrap gap-1">
                {views.map(({ value, label }) => <Link key={value} href={url("view", value)} scroll={false}
                    aria-current={query.view === value ? "page" : undefined}
                    className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-text-secondary hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-primary aria-[current=page]:bg-surface-elevated aria-[current=page]:text-primary">
                    {label}
                </Link>)}
            </nav>
            <div className="w-full sm:w-52">
            <Select id={id + "-sort"} label="Sort by" value={query.sort} options={sorts}
                onChange={(value) => { if (value) router.push(url("sort", value), { scroll: false }); }} />
            </div>
        </div>
        {query.status && <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-secondary">Status filter</span><GoalBadge status={query.status} />
            <Link href={goalsPath + "?" + new URLSearchParams({ view: query.view, sort: query.sort })}
                scroll={false} className="inline-flex min-h-11 items-center px-2 text-sm text-primary underline">Clear status filter</Link>
        </div>}
        {!parsed.success ? <LoadError message="The goal filters in this URL are invalid." onRetry={() => router.replace(goalsPath)} />
            : resource.error ? <LoadError message={resource.error} onRetry={resource.reload} />
                : !resource.data ? <GoalsLoading /> : <>
                    {resource.data.goals.length === 0 ? <Card className="p-5 text-sm text-text-secondary">
                        {query.status ? `No goals with status ${statusLabels[query.status]} in this view.` : empty[query.view]}</Card>
                        : <ul aria-label="Goals" className="grid gap-3 lg:grid-cols-2 lg:gap-4">
                            {resource.data.goals.map((goal) => <GoalCard key={goal.id} goal={goal} />)}
                        </ul>}
                    {(query.offset > 0 || resource.data.hasMore) && <nav aria-label="Goal pages" className="flex flex-wrap justify-between gap-2">
                        {query.offset > 0 && <Link href={url("offset", String(Math.max(0, query.offset - pageSize)))} className="inline-flex min-h-11 items-center px-2 text-primary underline">Previous page</Link>}
                        {resource.data.hasMore && query.offset + pageSize <= 999999 && <Link href={url("offset", String(query.offset + pageSize))} className="ml-auto inline-flex min-h-11 items-center px-2 text-primary underline">Next page</Link>}
                    </nav>}
                </>}
    </div>;
}
