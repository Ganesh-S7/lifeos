"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Activity, CalendarCheck, CircleCheck, Target } from "lucide-react";
import { Card, LoadError, Select, Skeleton, Stat } from "@/components/ui";
import { goalPath, goalsPath } from "../api/goals";
import { habitApiQuery, habitPath } from "../api/habits";
import { goalsHabitsApi, goalsHabitsPath, overviewRange, overviewRanges } from "../api/overview";
import { useGoalsHabitsResource } from "../hooks/use-resource";
import type { GoalsHabitsOverview } from "../server/overview-service";
import { GoalListItem } from "./goal-display";
import { GoalForm } from "./goal-form";
import { HabitForm } from "./habit-form";
import { GoalStatusDistribution, HabitActivityTrend } from "./overview-charts";
import { TodayHabits } from "./today-habits";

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

    return <div className="min-w-0 space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
            <div><h1 className="text-2xl font-semibold tracking-tight">Goals & Habits</h1>
                <p className="mt-1 text-sm text-text-secondary">See what you’re working toward and what’s scheduled today.</p></div>
            {resource.owner && <div key={resource.owner} role="group" aria-label="Overview actions" className="flex flex-wrap gap-2">
                <GoalForm triggerLabel="Add Goal" onSaved={(goal) => router.push(goalPath(goal.id))} />
                <HabitForm triggerLabel="Add Habit" onSaved={(habit) => router.push(habitPath(habit.id))} />
            </div>}
        </header>
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : !data ? <OverviewLoading /> : <>
            <div role="group" aria-label="Goals and habits summary" className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Open Goals" value={String(data.openGoalCount)} icon={Target} compactMobile className="border-t-2 border-t-primary" />
                <Stat label="Goals Completed" value={String(data.completedGoalCount)} icon={CircleCheck} compactMobile className="border-t-2 border-t-success" />
                <Stat label="Active Habits" value={String(data.activeHabitCount)} icon={Activity} compactMobile className="border-t-2 border-t-info" />
                <Stat label="Today’s Progress" value={data.todayProgress.eligible ? `${data.todayProgress.completed} / ${data.todayProgress.eligible}` : "—"}
                    description={data.todayProgress.eligible ? "Eligible habits completed" : "No eligible habits today"}
                    icon={CalendarCheck} compactMobile className="border-t-2 border-t-warning" />
            </div>
            <TodayHabits resource={{ ...resource, data: data.todayHabits }}
                emptyMessage={data.habitCount === 0 ? "No habits yet. Add a habit to start tracking." : undefined} />
            <div className="grid min-w-0 gap-5 lg:grid-cols-2">
                <Card className="flex min-w-0 flex-col justify-center p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div><h2 className="text-sm font-semibold">Habit activity trend</h2>
                            <p className="mt-1 text-xs text-text-secondary">Completions by calendar date.</p></div>
                        <div className="w-32 max-w-full">
                            <Select id="habit-activity-range" label="Activity range" value={days} options={rangeOptions} triggerClassName="min-h-11"
                                onChange={(value) => { if (value) router.push(goalsHabitsPath + "?days=" + value, { scroll: false }); }} />
                        </div>
                    </div>
                    <HabitActivityTrend activity={data.activity} days={data.days} />
                </Card>
                <GoalStatusDistribution counts={data.statusCounts} total={data.goalCount} />
            </div>
            <Card className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
                    <div><h2 className="text-sm font-semibold">Active goals</h2><p className="mt-1 text-xs text-text-secondary">Recently updated open goals.</p></div>
                    <Link href={goalsPath + "?view=ACTIVE"} className="inline-flex min-h-11 items-center px-1 text-sm text-primary underline">View all active goals</Link>
                </div>
                {data.activeGoals.length > 0 ? <ul className="mt-2 divide-y divide-border">
                    {data.activeGoals.map((goal) => <GoalListItem key={goal.id} goal={goal} />)}
                </ul> : <p className="p-4 text-sm text-text-secondary">{data.goalCount ? "No active goals." : "No goals yet. Add a goal to get started."}</p>}
            </Card>
        </>}
    </div>;
}
