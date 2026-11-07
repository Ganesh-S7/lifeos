"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Flag, Minus, Target } from "lucide-react";
import { Badge, Button, Card, LoadError } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { habitApiQuery, habitPath, habitsApi, writeHabitCompletion } from "../api/habits";
import { useGoalsHabitsMutation, useGoalsHabitsResource } from "../hooks/use-resource";
import type { HabitWeek } from "../server/habit-week-service";
import type { HabitCalendarDay } from "../utils/habit-tracking";
import { CompletionConfirmation } from "./completion-confirmation";
import { categoryLabel } from "./goal-display";
import { HabitsLoading, weekdays } from "./habit-display";

type Row = HabitWeek["habits"][number];
type Selection = { habit: Row; day: HabitCalendarDay };
const columns = "lg:grid-cols-[minmax(0,1fr)_minmax(6.5rem,0.65fr)_repeat(7,3rem)]";
const unavailable: Record<string, string> = { UNSCHEDULED: "Unscheduled", PAUSED: "Paused", ARCHIVED: "Archived", FUTURE: "Future",
    SCHEDULED: "Read-only", FLEXIBLE: "Read-only", COMPLETED: "Completed, read-only" };

function DateLabel({ date, index, today }: { date: string; index: number; today: string }) {
    const day = weekdays[index];
    return <time dateTime={date} aria-current={date === today ? "date" : undefined}
        className={`mx-auto flex w-full max-w-11 flex-col items-center rounded-md py-1 text-[10px] leading-4 ${date === today ? "bg-primary-subtle font-semibold text-primary" : "text-text-secondary"}`}>
        <span aria-hidden="true">{day.slice(0, 3)}</span><span className="sr-only">{day}</span>
        <span className="font-semibold tabular-nums">{Number(date.slice(-2))}</span>
    </time>;
}

function WeekCell({ day, name, today, locked, onSelect }: {
    day: HabitCalendarDay; name: string; today: string; locked: boolean; onSelect: (opener: HTMLButtonElement) => void;
}) {
    const checked = day.state === "COMPLETED";
    const description = day.quotaReached ? "Weekly target achieved" : unavailable[day.state];
    const label = name + " · " + formatDateDisplay(day.date);
    const surface = "mx-auto flex h-11 w-full max-w-12 items-center justify-center rounded-md";
    const mark = checked ? <span className="grid size-6 place-items-center rounded-md bg-primary text-primary-foreground"><Check aria-hidden="true" className="size-4" /></span>
        : day.action ? <span className="size-6 rounded-md border border-text-muted/60 bg-surface-elevated group-hover:border-primary" />
            : <Minus aria-hidden="true" className="size-3.5 text-text-muted" />;
    return day.action ? <button type="button" role="checkbox" aria-checked={checked} aria-label={label}
        disabled={locked} data-week-date={day.date} data-week-state={day.state} onClick={(event) => onSelect(event.currentTarget)}
        className={surface + " group focus-visible:outline-2 focus-visible:outline-primary motion-safe:transition-colors hover:bg-surface-hover disabled:opacity-60 " +
            (day.date === today ? "bg-primary-subtle/50" : "")}>{mark}</button>
        : <div role="checkbox" aria-checked={checked} aria-disabled="true" aria-label={label + " · " + description} title={description}
            data-week-date={day.date} data-week-state={day.state} className={surface}>{mark}</div>;
}

export function WeeklyHabitTracker({ refreshKey, onChanged, overview = false }: {
    refreshKey?: number; onChanged: () => void; overview?: boolean;
}) {
    const [offset, setOffset] = useState(0);
    const [selection, setSelection] = useState<Selection | null>(null);
    const [feedback, setFeedback] = useState("");
    const headingId = useId();
    const heading = useRef<HTMLHeadingElement>(null);
    const opener = useRef<HTMLButtonElement>(null);
    const resource = useGoalsHabitsResource<HabitWeek>("habits", habitApiQuery(habitsApi + "/week", { offset: String(offset) }), refreshKey);
    const mutation = useGoalsHabitsMutation();
    const data = resource.data;
    const locked = mutation.pending || resource.refreshing;

    function correct({ habit, day }: Selection, confirm: boolean) {
        if (!day.action || locked) return;
        setFeedback("");
        const complete = day.action === "COMPLETE";
        void mutation.run((signal) => writeHabitCompletion(habit.id, day.date, complete, confirm, signal), () => {
            setSelection(null);
            setFeedback((complete ? "Completed " : "Undid completion for ") + habit.name + " · " + formatDateDisplay(day.date));
            resource.reload();
            onChanged();
        }, () => { setSelection(null); resource.reload(); onChanged(); });
    }

    return <Card role="region" aria-labelledby={headingId}
        className={"min-w-0 rounded-2xl bg-surface-elevated " + (overview ? "border-primary/25 shadow-none" : "")}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-3 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-subtle text-primary"><CalendarDays aria-hidden="true" className="size-5" /></span>
                <div>
                    <h2 id={headingId} ref={heading} tabIndex={-1} className="font-semibold tracking-tight">Weekly Habit Tracker</h2>
                    <p className="text-xs text-text-secondary">{data ? formatDateDisplay(data.dates[0]) + " – " + formatDateDisplay(data.dates[6]) : "Your Monday–Sunday check-ins"}</p>
                    {overview && <p className="mt-1 text-xs text-text-secondary">Check in here and see your progress for the week.</p>}
                </div>
            </div>
            <Badge variant="brand">This week</Badge>
        </header>
        {resource.error ? <div className="p-3"><LoadError message={resource.error} onRetry={resource.reload} /></div>
            : !data ? <div className="p-3"><HabitsLoading /></div>
            : !data.habits.length ? <div className={overview ? "px-4 py-5 sm:px-5" : "p-4"}>
                <p className="text-sm text-text-secondary">{offset ? "No more active habits." : "No active habits to track this week."}</p>
                {overview && offset === 0 && <p className="mt-1 text-xs text-text-secondary">Add a habit to start checking in.</p>}
            </div>
            : <>
                <div aria-hidden="true" className={`hidden items-center gap-2 border-b border-border bg-surface-subtle/50 px-4 py-1.5 text-xs font-medium text-text-secondary lg:grid ${columns}`}>
                    <span>Habit</span><span>Weekly progress</span>
                    {data.dates.map((date, index) => <DateLabel key={date} date={date} index={index} today={data.today} />)}
                </div>
                <ul aria-label="Active habit check-ins" aria-busy={locked}
                    className="space-y-2 p-1.5 sm:p-3 lg:divide-y lg:divide-border lg:space-y-0 lg:p-0">
                    {data.habits.map((habit) => <li key={habit.id} className={`grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-xl border border-border-subtle bg-surface p-1.5 sm:p-3 lg:gap-2 lg:rounded-none lg:border-0 lg:bg-transparent lg:px-4 lg:py-2 ${columns}`}>
                        <div className="min-w-0 px-1.5 lg:px-0">
                            <Link href={habitPath(habit.id)} className="inline-flex min-h-11 items-center wrap-anywhere text-sm font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-primary lg:min-h-8">{habit.name}</Link>
                            {(habit.category || habit.linkedGoal) && <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-text-secondary">
                                {categoryLabel(habit.category)}
                                {habit.linkedGoal && <span className="flex min-w-0 items-center gap-1"><Flag aria-hidden="true" className="size-3 shrink-0" />
                                    <span className="wrap-anywhere">{habit.linkedGoal.title}</span></span>}
                            </p>}
                        </div>
                        <div className="flex flex-col items-end gap-1 px-1.5 lg:items-start lg:px-0">
                            <span aria-label={`${habit.completed} of ${habit.total} this week`} className="flex items-center gap-1 text-xs font-semibold tabular-nums">
                                <Target aria-hidden="true" className="size-3.5 text-primary" />{habit.completed} / {habit.total}
                            </span>
                            {habit.targetAchieved && <Badge variant="success">Target Achieved</Badge>}
                        </div>
                        <div className="col-span-2 mt-1.5 grid min-w-0 grid-cols-7 border-t border-border-subtle pt-1 lg:contents">
                            {habit.days.map((day, index) => <div key={day.date} className="min-w-0">
                                <div className="lg:hidden"><DateLabel date={day.date} index={index} today={data.today} /></div>
                                <WeekCell day={day} name={habit.name} today={data.today} locked={locked} onSelect={(button) => {
                                    const next = { habit, day };
                                    if (day.date === data.today) correct(next, false);
                                    else { opener.current = button; mutation.clear(); setSelection(next); }
                                }} />
                            </div>)}
                        </div>
                    </li>)}
                </ul>
            </>}
        {data && (offset > 0 || data.nextOffset !== null) && <nav aria-label="Weekly tracker pages" className="flex justify-end gap-1 border-t border-border p-2">
            <Button aria-label="Previous habits" variant="ghost" className="min-h-11 min-w-11 px-2" disabled={offset === 0 || locked}
                onClick={() => setOffset(Math.max(0, offset - 20))}><ChevronLeft aria-hidden="true" className="size-4" /></Button>
            <Button aria-label="Next habits" variant="ghost" className="min-h-11 min-w-11 px-2" disabled={data.nextOffset === null || locked}
                onClick={() => { if (data.nextOffset !== null) setOffset(data.nextOffset); }}><ChevronRight aria-hidden="true" className="size-4" /></Button>
        </nav>}
        {feedback && <p role="status" className="sr-only">{feedback}</p>}
        {!selection && mutation.error && <p role="alert" className="px-3 pb-3 text-sm text-danger">{mutation.error}</p>}
        <CompletionConfirmation selection={selection && { name: selection.habit.name, date: selection.day.date, undo: selection.day.action === "UNDO" }}
            pending={mutation.pending} locked={locked} error={mutation.error}
            onDismiss={() => { if (!mutation.busy()) setSelection(null); }}
            onConfirm={() => { if (selection) correct(selection, true); }}
            onCloseAutoFocus={(event) => {
                event.preventDefault();
                if (opener.current?.isConnected && !opener.current.disabled) opener.current.focus();
                else heading.current?.focus();
            }} />
    </Card>;
}
