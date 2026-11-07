"use client";

import Link from "next/link";
import { Badge, Card, LoadError } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { habitApiQuery, habitPath, habitsApi, habitsPath } from "../api/habits";
import { useGoalsHabitsResource } from "../hooks/use-resource";
import type { TodayHabitsData } from "../server/habit-tracking-service";
import { HabitsLoading } from "./habit-display";

export function useTodayHabits() {
    return useGoalsHabitsResource<TodayHabitsData>("habits", habitApiQuery(habitsApi + "/today"));
}

export function TodayHabits({ resource, emptyMessage = "No habits scheduled today." }: {
    resource: Pick<ReturnType<typeof useTodayHabits>, "data" | "error" | "reload">; emptyMessage?: string;
}) {
    const data = resource.data;
    return <Card className="min-w-0 space-y-2 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Today’s Habits</h2>
            {data && <p className="text-sm text-text-secondary"><time dateTime={data.today}>{formatDateDisplay(data.today)}</time> · {data.pendingCount} pending</p>}
        </div>
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : !data ? <HabitsLoading />
            : data.habits.length === 0 ? <p className="text-sm text-text-secondary">{emptyMessage}</p>
            : <ul className="divide-y divide-border">
                {data.habits.map((habit) => <li key={habit.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-1">
                    <Link href={habitPath(habit.id)} className="inline-flex min-h-11 min-w-0 items-center wrap-anywhere text-sm font-medium text-primary underline">{habit.name}</Link>
                    {habit.completed && <Badge variant="success">Completed today</Badge>}
                    {habit.pending && <Badge variant="neutral">Pending</Badge>}
                    {habit.weekly && <>
                        <span className="text-xs text-text-secondary">{habit.weekly.actual} of {habit.weekly.target} this week</span>
                        {habit.weekly.targetAchieved && <Badge variant="success">Target achieved</Badge>}
                    </>}
                </li>)}
            </ul>}
        {data && data.scheduledCount > data.habits.length && <Link href={habitsPath}
            className="inline-flex min-h-11 items-center text-sm text-primary underline">View all today’s habits</Link>}
    </Card>;
}
