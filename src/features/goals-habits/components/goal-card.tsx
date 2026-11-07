"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CalendarDays, Check, Circle, Flag, ListChecks, Target, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { goalApi, goalPath } from "../api/goals";
import { useGoalResource } from "../hooks/use-goals";
import type { GoalDetail, GoalList } from "../server/goal-service";
import { decimalMinorUnits } from "../utils/decimal";
import type { goalProgress } from "../utils/goal-progress";
import { categoryLabel, GoalBadge, GoalProgress, trackingLabels } from "./goal-display";

type Goal = GoalList["goals"][number];
const zero = BigInt(0);
const hundred = BigInt(100);
const identities = {
    OUTCOME: { Icon: Flag, tone: "bg-info-subtle text-info-foreground" },
    MEASURABLE: { Icon: TrendingUp, tone: "bg-primary-subtle text-primary" },
    MILESTONE: { Icon: ListChecks, tone: "bg-success-subtle text-success-foreground" },
};

export function GoalIdentity({ goal, title }: { goal: Pick<Goal, "trackingType" | "category">; title?: string }) {
    const { Icon, tone } = identities[goal.trackingType];
    return <div className="flex min-w-0 items-center gap-2.5">
        <span className={`grid shrink-0 place-items-center ${title ? "size-9 rounded-lg" : "size-10 rounded-xl"} ${tone}`}>
            <Icon aria-hidden="true" className={title ? "size-4" : "size-5"} />
        </span>
        <div className="min-w-0">
            {title ? <>
                <p className="wrap-anywhere text-sm font-semibold text-text-primary">{title}</p>
                <p className="mt-0.5 text-xs text-text-secondary">{categoryLabel(goal.category) ?? "Uncategorized"} · {trackingLabels[goal.trackingType]}</p>
            </> : <>
                <p className="text-xs font-semibold text-text-primary">{categoryLabel(goal.category) ?? "Uncategorized"}</p>
                <p className="text-xs text-text-secondary">{trackingLabels[goal.trackingType]}</p>
            </>}
        </div>
    </div>;
}

export function GoalTargetDate({ date }: { date: string }) {
    return <span className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
        <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
        Target <time dateTime={date}>{formatDateDisplay(date)}</time>
    </span>;
}

export function ActiveGoalRow({ goal }: { goal: Goal }) {
    return <li className="min-w-0">
        <Link href={goalPath(goal.id)}
            className="group grid min-h-11 min-w-0 gap-3 rounded-lg px-1 py-3.5 hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-primary sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_auto] sm:items-center sm:px-2">
            <div className="min-w-0 space-y-2">
                <GoalIdentity goal={goal} title={goal.title} />
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <GoalBadge status={goal.status} />
                    {goal.targetDate && <GoalTargetDate date={goal.targetDate} />}
                </div>
            </div>
            {goal.progress.visualPercent !== null && <div className="min-w-0">
                {goal.trackingType === "MEASURABLE" && <p className="mb-1 wrap-anywhere text-xs font-medium tabular-nums text-text-secondary">
                    {goal.currentValue} / {goal.targetValue} {goal.unit}
                </p>}
                <GoalProgress progress={goal.progress} />
            </div>}
            <ArrowUpRight aria-hidden="true" className="hidden size-4 text-primary sm:col-start-3 sm:block" />
        </Link>
    </li>;
}

export function MeasurableProgress({ goal, progress, detail = false }: {
    goal: Pick<Goal, "currentValue" | "targetValue" | "unit">; progress: ReturnType<typeof goalProgress>; detail?: boolean;
}) {
    if (!goal.targetValue) return null;
    const currentValue = goal.currentValue ?? "0.00";
    const remaining = decimalMinorUnits(goal.targetValue) - decimalMinorUnits(currentValue);
    const rest = remaining > zero ? `${remaining / hundred}.${String(remaining % hundred).padStart(2, "0")}` : "0.00";
    return <div className="space-y-3">
        <dl className={"grid min-w-0 grid-cols-2 gap-2 " + (detail ? "sm:grid-cols-3" : "")}>
            <div className="min-w-0"><dt className="text-xs text-text-secondary">Current value</dt>
                <dd className={`wrap-anywhere font-semibold tabular-nums ${detail ? "text-xl" : "text-sm"}`}>{currentValue} {goal.unit}</dd></div>
            <div className="min-w-0"><dt className="text-xs text-text-secondary">Target value</dt>
                <dd className={`wrap-anywhere font-semibold tabular-nums ${detail ? "text-xl" : "text-sm"}`}>{goal.targetValue} {goal.unit}</dd></div>
            {detail && <div className="min-w-0"><dt className="text-xs text-text-secondary">Remaining value</dt>
                <dd className="wrap-anywhere text-xl font-semibold tabular-nums">{rest} {goal.unit}</dd></div>}
        </dl>
        <GoalProgress progress={progress} prominent />
        {!detail && remaining > zero && <p className="wrap-anywhere text-xs text-text-secondary">{rest} {goal.unit} remaining</p>}
        {remaining < zero && <p className="text-xs font-medium text-success-foreground">Above target</p>}
    </div>;
}

function MilestonePreview({ goal }: { goal: Goal }) {
    const container = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        const node = container.current;
        if (!node) return;
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) { observer.disconnect(); setVisible(true); }
        }, { rootMargin: "160px" });
        observer.observe(node);
        return () => observer.disconnect();
    }, []);
    return <div ref={container} className="space-y-2">
        <GoalProgress progress={goal.progress} prominent />
        {visible ? <MilestoneEntries id={goal.id} version={goal.version} /> : <p className="text-xs text-text-secondary">Milestone checklist</p>}
    </div>;
}

function MilestoneEntries({ id, version }: { id: string; version: number }) {
    const { data, error } = useGoalResource<{ goal: GoalDetail }>(goalApi(id), version);
    if (error) return <p className="text-xs text-text-secondary">Milestone preview unavailable. Open the goal to see its checklist.</p>;
    if (!data) return <p className="text-xs text-text-secondary">Loading milestone preview…</p>;
    const { milestones } = data.goal;
    return <>
        <p className="text-xs font-medium text-text-secondary">{milestones.filter(({ isCompleted }) => isCompleted).length} / {milestones.length} milestones</p>
        <ul aria-label="Milestone preview" className="space-y-1">
            {milestones.slice(0, 3).map(({ id, title, isCompleted }) => {
                const Icon = isCompleted ? Check : Circle;
                return <li key={id} className="flex min-w-0 items-center gap-1.5 text-xs text-text-secondary">
                    <Icon aria-hidden="true" className={`size-3.5 shrink-0 ${isCompleted ? "text-success-foreground" : ""}`} />
                    <span className="sr-only">{isCompleted ? "Completed: " : "Open: "}</span><span className="truncate">{title}</span>
                </li>;
            })}
        </ul>
        {milestones.length > 3 && <p className="text-xs text-text-secondary">+{milestones.length - 3} more</p>}
    </>;
}

export function GoalCard({ goal }: { goal: Goal }) {
    return <li className="min-w-0">
        <Card className="group h-full rounded-2xl bg-surface-elevated motion-safe:transition-colors hover:border-primary/50">
            <Link href={goalPath(goal.id)} className="flex h-full min-w-0 flex-col gap-3 rounded-2xl p-4 focus-visible:outline-2 focus-visible:outline-primary sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <GoalIdentity goal={goal} />
                    <GoalBadge status={goal.status} />
                </div>
                <div className="min-w-0 space-y-1">
                    <h2 className="wrap-anywhere text-lg font-semibold leading-snug tracking-tight">{goal.title}</h2>
                    {goal.description && <p className="line-clamp-2 wrap-anywhere text-sm text-text-secondary">{goal.description}</p>}
                </div>
                {goal.trackingType !== "OUTCOME" && <div className="rounded-xl bg-surface-subtle/55 p-3">
                    {goal.trackingType === "MEASURABLE" ? <MeasurableProgress goal={goal} progress={goal.progress} />
                        : goal.progress.visualPercent === null
                            ? <p className="flex items-start gap-2 text-xs text-text-secondary">
                                <Target aria-hidden="true" className="size-4 shrink-0 text-primary" />Add a milestone to start tracking progress.
                            </p>
                            : <MilestonePreview goal={goal} />}
                </div>}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border-subtle pt-3">
                    {goal.targetDate && <GoalTargetDate date={goal.targetDate} />}
                    <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-primary">
                        View details <ArrowUpRight aria-hidden="true" className="size-4" />
                    </span>
                </div>
            </Link>
        </Card>
    </li>;
}
