"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { Check, Sparkles } from "lucide-react";
import { Button, Card, LoadError, Skeleton, SkeletonRegion } from "@/components/ui";
import { careerApplicationPath } from "@/features/career/api/career-api";
import { ApplicationStatus } from "@/features/career/components/application-status";
import { goalPath, goalsPath } from "@/features/goals-habits/api/goals";
import { habitPath, habitsPath, writeHabitCompletion } from "@/features/goals-habits/api/habits";
import { GoalIdentity, GoalTargetDate } from "@/features/goals-habits/components/goal-card";
import { GoalBadge, GoalProgress } from "@/features/goals-habits/components/goal-display";
import { useGoalsHabitsMutation } from "@/features/goals-habits/hooks/use-resource";
import type { DashboardSummary } from "../server/dashboard-summary";
import { useDashboardSnapshot } from "./dashboard-history";

type Habits = Extract<DashboardSummary["goalsHabits"], { ok: true }>["data"]["todayHabits"];

function PreviewCard({ title, href, label, children, fill = false }: { title: string; href: string; label: string; children: ReactNode; fill?: boolean }) {
    const heading = useId();
    return <Card role="region" aria-labelledby={heading} className={`min-w-0 ${fill ? "@min-[800px]:flex @min-[800px]:h-full @min-[800px]:flex-col" : ""}`}>
        <header className="flex flex-wrap items-center justify-between gap-x-3 border-b border-border-subtle px-4 py-1 sm:px-5">
            <h2 id={heading} className="text-sm font-semibold text-text-primary">{title}</h2>
            <Link href={href} className="inline-flex min-h-11 items-center rounded-sm text-xs font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">{label}</Link>
        </header>
        <div className={`min-w-0 px-4 py-3 sm:px-5 ${fill ? "@min-[800px]:flex @min-[800px]:flex-1 @min-[800px]:flex-col" : ""}`}>{children}</div>
    </Card>;
}

function PreviewState({ title, error, retry }: { title: string; error?: string; retry: () => void }) {
    return error ? <LoadError message={error} onRetry={retry} /> :
        <SkeletonRegion label={`Loading ${title}`} className="space-y-2 py-1"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" /></SkeletonRegion>;
}

export function TodayHabitsPreview() {
    const { summary } = useDashboardSnapshot();
    const section = summary.data?.goalsHabits;
    return <PreviewCard title="Today’s Habits" href={habitsPath} label="View All Habits" fill>
        {summary.data && section?.ok ? <HabitCheckIns today={summary.data.today} preview={section.data.todayHabits}
            refreshing={summary.refreshing} refreshError={summary.error} reload={summary.retry} /> :
            <PreviewState title="today’s habits" error={summary.error ?? (section?.ok === false ? section.message : undefined)} retry={summary.retry} />}
    </PreviewCard>;
}

function HabitCheckIns({ today, preview, refreshing, refreshError, reload }: {
    today: string; preview: Habits; refreshing: boolean; refreshError?: string; reload: () => void;
}) {
    const mutation = useGoalsHabitsMutation();
    const [lastChanged, setLastChanged] = useState<string>();
    const pending = preview.habits.filter((habit) => habit.pending);
    const completed = preview.habits.filter((habit) => habit.completed);
    const previewLimit = 3;
    const pendingSlots = Math.min(pending.length, completed.length ? previewLimit - 1 : previewLimit);
    const take = (rows: Habits["habits"], limit: number) => {
        const pinned = rows.find((habit) => habit.id === lastChanged);
        if (!pinned || limit === 0 || rows.indexOf(pinned) < limit) return rows.slice(0, limit);
        return [...rows.slice(0, limit - 1), pinned];
    };
    const habits = [...take(pending, pendingSlots), ...take(completed, previewLimit - pendingSlots)];
    const locked = mutation.pending || refreshing || Boolean(refreshError);
    const percent = preview.eligibleCount > 0 ? Math.min(100, Math.max(0, Math.round(preview.completedCount / preview.eligibleCount * 100))) : 0;

    return <div aria-busy={mutation.pending || refreshing} className="flex flex-col gap-3 @min-[800px]:flex-1">
        {preview.eligibleCount > 0 ? <div className="space-y-2.5 rounded-lg bg-primary/5 px-3 py-2.5">
            <div aria-live="polite" className="flex flex-wrap items-baseline justify-between gap-1 text-xs text-text-secondary">
                <strong className="font-semibold text-text-primary">{preview.completedCount} of {preview.eligibleCount} completed</strong>
                <span>{preview.pendingCount} remaining · {percent}%</span>
            </div>
            <div role="progressbar" aria-label="Today’s habit completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
                className="h-1.5 overflow-hidden rounded-full bg-primary/10">
                <div className="h-full rounded-full bg-primary motion-safe:transition-[width]" style={{ width: `${percent}%` }} />
            </div>
        </div> : <div className="flex items-start gap-2.5 rounded-lg bg-primary/5 px-3 py-3 text-text-secondary">
            <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <p className="text-sm">No habits scheduled for today.</p>
        </div>}
        {habits.length ? <ul aria-label="Today’s habit preview" className="space-y-2">
            {habits.map((habit) => <li key={habit.id} className={`grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5 rounded-lg border p-2 ${habit.completed ? "border-primary/15 bg-primary/5" : "border-border-subtle bg-surface-subtle/40"}`}>
                <Button variant="outline" role="checkbox" aria-label={`${habit.name} completed today`} aria-checked={habit.completed}
                    aria-disabled={locked} className={`size-11 min-h-11 shrink-0 rounded-full p-0 aria-disabled:opacity-60 ${habit.completed ? "border-primary/30 bg-primary/10 text-primary" : "border-border bg-surface"}`}
                    onClick={() => {
                        if (locked) return;
                        void mutation.run((signal) => writeHabitCompletion(habit.id, today, !habit.completed, false, signal), () => {
                            setLastChanged(habit.id);
                            reload();
                        }, reload);
                    }}>
                    {habit.completed && <Check aria-hidden="true" className="size-4" />}
                </Button>
                <Link href={habitPath(habit.id)} aria-label={habit.name} className="group flex min-h-11 min-w-0 flex-col justify-center gap-0.5 rounded-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-primary">
                    <span className={`text-sm leading-5 font-medium group-hover:text-primary ${habit.completed ? "text-primary" : "text-text-primary"}`}>{habit.name}</span>
                    <span className="text-xs leading-4 text-text-secondary">
                        {habit.weekly ? <>{habit.weekly.actual} of {habit.weekly.target} this week{habit.weekly.targetAchieved ? " · Target achieved" : ""}</> : "Scheduled today"}
                    </span>
                </Link>
            </li>)}
        </ul> : null}
        {preview.eligibleCount > habits.length && <p className="text-xs text-text-secondary @min-[800px]:mt-auto">Showing {habits.length} of {preview.eligibleCount} habits.</p>}
        {mutation.error && <p role="alert" className="text-sm text-danger">{mutation.error}</p>}
        {refreshError && <LoadError message={refreshError} onRetry={reload} />}
    </div>;
}

export function OpenGoalsPreview() {
    const { summary } = useDashboardSnapshot();
    const section = summary.data?.goalsHabits;
    return <PreviewCard title="Open Goals" href={goalsPath} label="View All Goals">
        {section?.ok ? <>
            {section.data.openGoals.length ? <ul className="divide-y divide-border-subtle" aria-label="Open goal preview">
                {section.data.openGoals.map((goal) => <li key={goal.id} className="min-w-0">
                    <Link href={goalPath(goal.id)} className="block min-h-11 min-w-0 space-y-1.5 rounded-sm py-3 hover:bg-surface-hover/50 focus-visible:outline-2 focus-visible:outline-primary [&>div:first-child]:items-start">
                        <GoalIdentity goal={goal} title={goal.title} />
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><GoalBadge status={goal.status} />
                            {goal.targetDate && <GoalTargetDate date={goal.targetDate} />}</div>
                        {goal.trackingType === "MEASURABLE" && <p className="wrap-anywhere text-xs tabular-nums text-text-secondary">{goal.currentValue} / {goal.targetValue} {goal.unit}</p>}
                        {goal.milestones && <p className="text-xs tabular-nums text-text-secondary">{goal.milestones.completed} / {goal.milestones.total} milestones</p>}
                        <GoalProgress progress={goal.progress} />
                    </Link>
                </li>)}
            </ul> : <p className="text-sm text-text-secondary">No open goals yet.</p>}
            {summary.error && <LoadError message={summary.error} onRetry={summary.retry} />}
        </> : <PreviewState title="open goals" error={summary.error ?? (section?.ok === false ? section.message : undefined)} retry={summary.retry} />}
    </PreviewCard>;
}

export function CareerSnapshot() {
    const { summary } = useDashboardSnapshot();
    const section = summary.data?.career;
    return <PreviewCard title="Career Snapshot" href="/career" label="Open Career">
        {section?.ok ? <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-x-3">
                <div className="min-w-0"><dt className="text-xs text-text-secondary">Active applications</dt>
                    <dd className="mt-1 wrap-anywhere text-lg leading-6 font-semibold tabular-nums">{section.data.activeApplicationCount}</dd></div>
                <div className="min-w-0"><dt className="text-xs text-text-secondary">Submitted in previous 7 days</dt>
                    <dd className="mt-1 wrap-anywhere text-lg leading-6 font-semibold tabular-nums">{section.data.submittedPreviousSevenDays}</dd></div>
            </dl>
            <div className="border-t border-border-subtle pt-3">
                <h3 className="text-xs font-medium text-text-secondary">Recently updated</h3>
                {section.data.recentApplications.length ? <ul className="divide-y divide-border-subtle">
                    {section.data.recentApplications.map(({ id, company, role, status }) => <li key={id}>
                        <Link href={careerApplicationPath(id)} className="group flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-sm py-2.5 focus-visible:outline-2 focus-visible:outline-primary">
                            <div className="min-w-0 flex-1 basis-28 space-y-0.5"><p className="wrap-anywhere text-sm font-medium group-hover:text-primary">{company}</p>
                                <p className="wrap-anywhere text-xs text-text-secondary">{role}</p></div>
                            <ApplicationStatus status={status} />
                        </Link>
                    </li>)}
                </ul> : <p className="pt-2 text-sm text-text-secondary">No recent applications.</p>}
            </div>
            {summary.error && <LoadError message={summary.error} onRetry={summary.retry} />}
        </div> : <PreviewState title="Career snapshot" error={summary.error ?? (section?.ok === false ? section.message : undefined)} retry={summary.retry} />}
    </PreviewCard>;
}
