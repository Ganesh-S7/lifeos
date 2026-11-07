"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CalendarCheck, Repeat2 } from "lucide-react";
import { Card, LoadError } from "@/components/ui";
import { habitApiQuery, habitsApi, habitPath, habitsPath } from "../api/habits";
import { useGoalsHabitsResource } from "../hooks/use-resource";
import { habitListSchema } from "../schemas/foundation-schema";
import type { HabitList } from "../server/habit-service";
import { categoryLabel } from "./goal-display";
import { HabitActions } from "./habit-actions";
import { HabitBadge, habitScheduleLabel, HabitsLoading, LinkedGoal, PendingTarget } from "./habit-display";
import { HabitForm } from "./habit-form";
import { WeeklyHabitTracker } from "./weekly-habit-tracker";

const pageSize = 20;
const views = { ACTIVE: "Active", PAUSED: "Paused", ARCHIVED: "Archived", ALL: "All" } as const;
const empty = { ACTIVE: "No active habits.", PAUSED: "No paused habits.", ARCHIVED: "No archived habits.", ALL: "No habits yet." };

function listPath(view: string, offset = 0) {
    return habitsPath + "?" + new URLSearchParams({ view, ...(offset ? { offset: String(offset) } : {}) });
}

export function HabitsPage() {
    const router = useRouter();
    const search = useSearchParams();
    const parsed = habitListSchema.safeParse({ view: search.get("view") ?? undefined, offset: search.get("offset") ?? undefined });
    const { view, offset } = parsed.success ? parsed.data : habitListSchema.parse({});
    const resource = useGoalsHabitsResource<HabitList>("habits", habitApiQuery(habitsApi, { view, offset: String(offset), limit: String(pageSize) }));
    const data = resource.data;
    const [weekRevision, setWeekRevision] = useState(0);

    function refreshHabits() {
        resource.reload();
        setWeekRevision((value) => value + 1);
    }

    return <div className="min-w-0 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
            <div><h1 className="text-2xl font-semibold tracking-tight">Habits</h1>
                <p className="mt-1 text-sm text-text-secondary">Manage your habits and their schedules.</p></div>
            {resource.owner && <HabitForm key={resource.owner} onSaved={(habit) => router.push(habitPath(habit.id))} />}
        </header>
        {resource.owner && <WeeklyHabitTracker key={resource.owner} refreshKey={weekRevision} onChanged={resource.reload} />}
        <nav aria-label="Habit views" className="flex flex-wrap gap-2">
            {Object.entries(views).map(([value, label]) => <Link key={value} href={listPath(value)} scroll={false}
                aria-current={value === view ? "page" : undefined}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border px-3 text-sm hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-primary aria-[current=page]:bg-primary-subtle aria-[current=page]:text-primary">
                {label}
            </Link>)}
        </nav>
        {!parsed.success ? <LoadError message="The habit filters in this URL are invalid." onRetry={() => router.replace(habitsPath)} />
            : resource.error ? <LoadError message={resource.error} onRetry={resource.reload} />
            : !data ? <HabitsLoading /> : <>
                {resource.refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing habits…</p>}
                {data.habits.length === 0 ? <Card className="p-5 text-sm text-text-secondary">{empty[view]}</Card>
                    : <ul aria-label="Manage habits" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {data.habits.map((habit) => <li key={habit.id} className="min-w-0">
                            <Card className="h-full min-w-0 rounded-xl bg-surface-elevated p-3.5">
                                <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5">
                                    <span className="mt-1 grid size-9 place-items-center rounded-lg bg-primary-subtle text-primary">
                                        <Repeat2 aria-hidden="true" className="size-4" />
                                    </span>
                                    <Link href={habitPath(habit.id)} className="inline-flex min-h-11 items-center wrap-anywhere rounded-sm text-sm font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                                        {habit.name}
                                    </Link>
                                    <HabitActions compact habit={habit} refreshing={resource.refreshing} onSaved={refreshHabits} reload={refreshHabits}
                                        onDeleted={() => {
                                            setWeekRevision((value) => value + 1);
                                            if (data.habits.length === 1 && offset > 0) router.replace(listPath(view, Math.max(0, offset - pageSize)));
                                            else resource.reload();
                                        }} />
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <HabitBadge state={habit.current?.lifecycleState} />
                                    {habit.category && <span className="text-xs text-text-secondary">{categoryLabel(habit.category)}</span>}
                                </div>
                                {habit.current && <p className="mt-2 flex items-center gap-1.5 text-sm text-text-secondary">
                                    <CalendarCheck aria-hidden="true" className="size-4 shrink-0 text-primary" />{habitScheduleLabel(habit.current)}
                                </p>}
                                {habit.weekly && <p className="mt-1 text-xs font-medium text-text-secondary">{habit.weekly.actual} / {habit.weekly.target} this week</p>}
                                <PendingTarget pending={habit.pending} />
                                {habit.linkedGoal && <div className="text-sm"><LinkedGoal goal={habit.linkedGoal} /></div>}
                            </Card>
                        </li>)}
                    </ul>}
                {(offset > 0 || data.hasMore) && <nav aria-label="Habit pages" className="flex flex-wrap justify-between gap-2">
                    {offset > 0 && <Link href={listPath(view, Math.max(0, offset - pageSize))} className="inline-flex min-h-11 items-center px-2 text-primary underline">Previous page</Link>}
                    {data.hasMore && offset + pageSize <= 999999 && <Link href={listPath(view, offset + pageSize)} className="ml-auto inline-flex min-h-11 items-center px-2 text-primary underline">Next page</Link>}
                </nav>}
            </>}
    </div>;
}
