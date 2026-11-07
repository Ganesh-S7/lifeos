"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, LoadError } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { habitApi, habitApiQuery, habitsPath } from "../api/habits";
import { useGoalsHabitsResource } from "../hooks/use-resource";
import type { HabitDetail } from "../server/habit-service";
import { categoryLabel } from "./goal-display";
import { HabitActions } from "./habit-actions";
import { HabitCalendar } from "./habit-calendar";
import { frequencyLabels, HabitBadge, HabitsLoading, LinkedGoal, PendingTarget, weekdays } from "./habit-display";

export function HabitDetailPage({ id }: { id: string }) {
    const router = useRouter();
    const resource = useGoalsHabitsResource<{ habit: HabitDetail }>("habits", habitApiQuery(habitApi(id)));
    const habit = resource.data?.habit;
    const period = habit?.current;

    return <div className="min-w-0 space-y-4">
        <Link href={habitsPath} className="inline-flex min-h-11 items-center text-sm text-primary underline">Back to habits</Link>
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : !habit ? <HabitsLoading /> : <>
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-2">
                    <h1 className="wrap-anywhere text-2xl font-semibold">{habit.name}</h1>
                    <HabitBadge state={period?.lifecycleState} />
                </div>
                <HabitActions key={JSON.stringify([resource.owner, id])} habit={habit} refreshing={resource.refreshing}
                    onSaved={(saved) => resource.replace({ habit: saved })} onDeleted={() => router.push(habitsPath)} reload={resource.reload} />
            </header>
            {resource.refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing habit…</p>}
            <Card className="min-w-0 space-y-3 p-4">
                <h2 className="font-semibold">Details</h2>
                {habit.description && <p className="whitespace-pre-wrap wrap-anywhere text-sm">{habit.description}</p>}
                <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div><dt className="text-text-secondary">Category</dt><dd>{categoryLabel(habit.category) ?? "No category"}</dd></div>
                    <div className="min-w-0"><dt className="text-text-secondary">Linked goal</dt><dd><LinkedGoal goal={habit.linkedGoal} /></dd></div>
                    <div><dt className="text-text-secondary">Created</dt><dd>{formatDateDisplay(new Date(habit.createdAt))}</dd></div>
                    <div><dt className="text-text-secondary">Updated</dt><dd>{formatDateDisplay(new Date(habit.updatedAt))}</dd></div>
                </dl>
            </Card>
            <Card className="min-w-0 space-y-3 p-4">
                <h2 className="font-semibold">Current schedule</h2>
                {period ? <dl className="grid gap-3 text-sm sm:grid-cols-3">
                    <div><dt className="text-text-secondary">Frequency</dt><dd>{frequencyLabels[period.frequencyType]}</dd></div>
                    {period.frequencyType === "SELECTED_DAYS" && <div><dt className="text-text-secondary">Weekdays</dt>
                        <dd>{period.selectedWeekdays.map((day) => weekdays[day - 1]).join(", ")}</dd></div>}
                    {period.frequencyType === "WEEKLY_TARGET" && <div><dt className="text-text-secondary">Times per week</dt><dd>{period.weeklyTarget}</dd></div>}
                    <div><dt className="text-text-secondary">Effective from</dt><dd><time dateTime={period.effectiveFrom}>{formatDateDisplay(period.effectiveFrom)}</time></dd></div>
                </dl> : <p className="text-sm text-text-secondary">No schedule is effective on this calendar date.</p>}
                <PendingTarget pending={habit.pending} />
            </Card>
            <HabitCalendar key={JSON.stringify([resource.owner, id])} habit={habit} version={habit.version}
                refreshing={resource.refreshing} onChanged={resource.reload} />
        </>}
    </div>;
}
