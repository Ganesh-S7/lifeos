"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Activity, ArrowRight, CalendarCheck, CircleCheck, Target } from "lucide-react";
import { Card, LoadError, Select, Skeleton, Stat } from "@/components/ui";
import { goalPath, goalsPath } from "../api/goals";
import { habitApiQuery, habitPath } from "../api/habits";
import { goalsHabitsApi, goalsHabitsPath, overviewRange, overviewRanges } from "../api/overview";
import { useGoalsHabitsResource } from "../hooks/use-resource";
import type { GoalsHabitsOverview } from "../server/overview-service";
import { ActiveGoalRow } from "./goal-card";
import { GoalForm } from "./goal-form";
import { HabitForm } from "./habit-form";
import { GoalStatusDistribution, HabitActivityTrend } from "./overview-charts";
import { WeeklyHabitTracker } from "./weekly-habit-tracker";

const rangeOptions = overviewRanges.map((value) => ({ value, label: value + " Days" }));

export function OverviewLoading() {
    return <div role="status" className="space-y-4">
        <span className="sr-only">Loading Goals & Habits overview…</span>
        <Skeleton className="h-28" /><Skeleton className="h-40" /><Skeleton className="h-64" />
    </div>;
}

export function GoalsHabitsOverviewPage() {
    const router = useRouter();
    const days = overviewRange(useSearchParams().get("days"));
    const resource = useGoalsHabitsResource<GoalsHabitsOverview>("habits", habitApiQuery(goalsHabitsApi, { days }));
    const data = resource.data;
    const progress = data?.todayProgress;

    return <div className="min-w-0 space-y-5 sm:space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
            <div className="min-w-0"><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Goals & Habits</h1>
                <p className="mt-1 max-w-lg text-sm text-text-secondary">Check in on your habits and keep your goals in sight.</p></div>
            {resource.owner && <div key={resource.owner} role="group" aria-label="Overview actions" className="flex flex-wrap gap-2">
                <GoalForm triggerLabel="Add Goal" onSaved={(goal) => router.push(goalPath(goal.id))} />
                <HabitForm triggerLabel="Add Habit" onSaved={(habit) => router.push(habitPath(habit.id))} />
            </div>}
        </header>
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : !data || !progress ? <OverviewLoading /> : <>
            <div role="group" aria-label="Goals and habits summary" className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
                {[
                    { label: "Open Goals", value: data.openGoalCount, Icon: Target, tone: "bg-primary-subtle text-primary" },
                    { label: "Goals Completed", value: data.completedGoalCount, Icon: CircleCheck, tone: "bg-success-subtle text-success-foreground" },
                    { label: "Active Habits", value: data.activeHabitCount, Icon: Activity, tone: "bg-info-subtle text-info-foreground" },
                    { label: "Today’s Progress", value: progress.eligible ? `${progress.completed} / ${progress.eligible}` : "—",
                        Icon: CalendarCheck, tone: "bg-warning-subtle text-warning-foreground",
                        description: progress.eligible ? "Eligible habits completed" : "No eligible habits today" },
                ].map(({ label, value, Icon, tone, description }) => <Stat key={label} label={label} value={String(value)} description={description}
                    labelInfo={<span className={`order-first grid size-7 shrink-0 place-items-center rounded-lg sm:size-8 ${tone}`}>
                        <Icon aria-hidden="true" className="size-4" />
                    </span>}
                    className="rounded-xl border-border-subtle bg-surface-elevated p-3 shadow-none sm:p-4" />)}
            </div>
            <WeeklyHabitTracker overview onChanged={resource.reload} />
            <section aria-labelledby="overview-analytics">
                <h2 id="overview-analytics" className="mb-3 text-base font-semibold tracking-tight">Activity & distribution</h2>
                <div className="grid min-w-0 gap-3 sm:gap-4 lg:grid-cols-2">
                    <Card className="flex min-w-0 flex-col rounded-2xl border-border-subtle bg-surface-elevated p-4 shadow-none sm:p-5">
                        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                            <div><h3 className="text-sm font-semibold">Habit activity trend</h3>
                                <p className="mt-1 text-xs text-text-secondary">Completions by calendar date.</p></div>
                            <div className="w-28 max-w-full">
                                <Select id="habit-activity-range" label="Activity range" value={days} options={rangeOptions} triggerClassName="min-h-11"
                                    onChange={(value) => { if (value) router.push(goalsHabitsPath + "?days=" + value, { scroll: false }); }} />
                            </div>
                        </div>
                        <HabitActivityTrend activity={data.activity} days={data.days} />
                    </Card>
                    <GoalStatusDistribution counts={data.statusCounts} total={data.goalCount} />
                </div>
            </section>
            <Card role="region" aria-labelledby="overview-active-goals" className="min-w-0 rounded-2xl border-border-subtle bg-surface-elevated px-4 shadow-none sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3">
                    <div><h2 id="overview-active-goals" className="font-semibold tracking-tight">Active goals</h2><p className="mt-1 text-xs text-text-secondary">Recently updated open goals.</p></div>
                    <Link href={goalsPath + "?view=ACTIVE"}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-subtle focus-visible:outline-2 focus-visible:outline-primary">
                        View all goals <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                </div>
                {data.activeGoals.length > 0 ? <ul className="divide-y divide-border-subtle border-t border-border-subtle">
                    {data.activeGoals.map((goal) => <ActiveGoalRow key={goal.id} goal={goal} />)}
                </ul> : <p className="border-t border-border-subtle py-4 text-sm text-text-secondary">{data.goalCount ? "No active goals." : "No goals yet. Add a goal to get started."}</p>}
            </Card>
        </>}
    </div>;
}
