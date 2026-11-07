"use client";

import { useId, useRef, useState } from "react";
import { Archive, Check, ChevronLeft, ChevronRight, Pause } from "lucide-react";
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, LoadError } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { habitApi, habitApiQuery, habitViewerTimeZone, writeHabitCompletion } from "../api/habits";
import { useGoalsHabitsMutation, useGoalsHabitsResource } from "../hooks/use-resource";
import type { HabitCalendarData } from "../server/habit-tracking-service";
import { calendarStorageDate, isoWeekday, viewerCalendarDate } from "../utils/calendar";
import { habitMonthBounds, shiftHabitMonth, type HabitCalendarDay } from "../utils/habit-tracking";
import { HabitsLoading, weekdays } from "./habit-display";

const labels: Record<HabitCalendarDay["state"], string> = {
    COMPLETED: "Completed", SCHEDULED: "Scheduled", UNSCHEDULED: "Unscheduled",
    FLEXIBLE: "Weekly target day", PAUSED: "Paused", ARCHIVED: "Archived", FUTURE: "Future",
};
const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function DayIcon({ state }: { state: HabitCalendarDay["state"] }) {
    if (state === "COMPLETED") return <Check aria-hidden="true" className="size-3.5" />;
    if (state === "PAUSED") return <Pause aria-hidden="true" className="size-3" />;
    if (state === "ARCHIVED") return <Archive aria-hidden="true" className="size-3" />;
    if (state === "SCHEDULED") return <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />;
    return null;
}

export function HabitCalendar({ habit, version, refreshing, onChanged }: {
    habit: { id: string; name: string }; version: number; refreshing: boolean; onChanged: () => void;
}) {
    const [month, setMonth] = useState(() => viewerCalendarDate(habitViewerTimeZone()).slice(0, 7));
    const [confirmation, setConfirmation] = useState<HabitCalendarDay | null>(null);
    const [feedback, setFeedback] = useState("");
    const headingId = useId();
    const heading = useRef<HTMLHeadingElement>(null);
    const opener = useRef<HTMLButtonElement>(null);
    const resource = useGoalsHabitsResource<HabitCalendarData>("habits", habitApiQuery(habitApi(habit.id) + "/calendar", { month }), version);
    const mutation = useGoalsHabitsMutation();
    const { first } = habitMonthBounds(month);
    const monthLabel = monthFormatter.format(calendarStorageDate(first));
    const previous = shiftHabitMonth(month, -1);
    const next = shiftHabitMonth(month, 1);
    const data = resource.data;
    const locked = mutation.pending || resource.refreshing || refreshing;

    function changeMonth(value: string | null) {
        if (!value || mutation.busy()) return;
        mutation.clear();
        setFeedback("");
        setMonth(value);
    }

    function correct(day: HabitCalendarDay, confirmed: boolean) {
        if (!day.action || locked) return;
        setFeedback("");
        const complete = day.action === "COMPLETE";
        void mutation.run(
            (signal) => writeHabitCompletion(habit.id, day.date, complete, confirmed, signal),
            (result) => {
                setConfirmation(null);
                setFeedback((complete ? "Completion recorded for " : "Completion removed for ") + formatDateDisplay(day.date) + ".");
                if (result.version === version) resource.reload();
                else onChanged();
            },
            () => { setConfirmation(null); resource.reload(); onChanged(); },
        );
    }

    const days = data ? [...Array<HabitCalendarDay | null>(isoWeekday(first) - 1).fill(null), ...data.days] : [];
    const rows = Array.from({ length: Math.ceil(days.length / 7) }, (_, row) => days.slice(row * 7, row * 7 + 7));

    return <Card role="region" aria-labelledby={headingId} className="min-w-0 space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
            <div className="min-w-0">
                <h2 id={headingId} ref={heading} tabIndex={-1} className="font-semibold">Habit calendar</h2>
                <p className="text-sm text-text-secondary" aria-live="polite">{monthLabel}</p>
            </div>
            <div className="flex gap-1">
                <Button aria-label="Previous month" variant="outline" className="size-11 min-h-11 p-0" disabled={!previous || mutation.pending} onClick={() => changeMonth(previous)}>
                    <ChevronLeft aria-hidden="true" className="size-4" />
                </Button>
                <Button aria-label="Next month" variant="outline" className="size-11 min-h-11 p-0" disabled={!next || mutation.pending} onClick={() => changeMonth(next)}>
                    <ChevronRight aria-hidden="true" className="size-4" />
                </Button>
            </div>
        </div>
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : !data ? <HabitsLoading /> : <>
            <table aria-label={monthLabel + " habit calendar"} aria-busy={locked} className="w-full table-fixed border-separate border-spacing-y-1 text-center text-sm">
                <thead><tr>{weekdays.map((day) => <th key={day} scope="col" className="pb-1 text-xs font-medium text-text-secondary">
                    <span aria-hidden="true">{day.slice(0, 3)}</span><span className="sr-only">{day}</span>
                </th>)}</tr></thead>
                <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>
                    {Array.from({ length: 7 }, (_, column) => {
                        const day = row[column];
                        if (!day) return <td key={column} />;
                        const today = day.date === data.today;
                        const label = formatDateDisplay(day.date) + ", " + labels[day.state] + (day.quotaReached ? ", weekly target achieved" : "");
                        const style = "flex h-11 w-full flex-col items-center justify-center rounded-md leading-4 " +
                            (day.state === "COMPLETED" ? "bg-primary-subtle font-semibold text-primary " : "text-text-secondary ") +
                            (today ? "ring-1 ring-inset ring-primary " : "");
                        const content = <><span>{Number(day.date.slice(-2))}</span><DayIcon state={day.state} /></>;
                        return <td key={column} className="px-px" data-date={day.date} data-state={day.state}>
                            {day.action ? <button type="button" className={style + "hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"}
                                disabled={locked} aria-current={today ? "date" : undefined}
                                aria-label={(day.action === "UNDO" ? "Undo completion for " : "Complete habit for ") + label}
                                onClick={(event) => {
                                    if (today) correct(day, false);
                                    else { opener.current = event.currentTarget; mutation.clear(); setConfirmation(day); }
                                }}>{content}</button>
                                : <div className={style} aria-current={today ? "date" : undefined} title={label}>
                                    <span className="sr-only">{label}</span><div aria-hidden="true" className="flex flex-col items-center">{content}</div>
                                </div>}
                        </td>;
                    })}
                </tr>)}</tbody>
            </table>
            <ul aria-label="Calendar legend" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
                {(["COMPLETED", "SCHEDULED", "PAUSED", "ARCHIVED"] as const).map((state) =>
                    <li key={state} className="inline-flex items-center gap-1.5"><DayIcon state={state} />{labels[state]}</li>)}
            </ul>
            <p className="text-xs text-text-secondary">Plain days may be unscheduled, flexible weekly target days, or future dates. You can change completions for today and the previous seven days.</p>
        </>}
        {feedback && <p role="status" className="text-sm text-text-secondary">{feedback}</p>}
        {!confirmation && mutation.error && <p role="alert" className="text-sm text-danger">{mutation.error}</p>}
        <Dialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open && !mutation.busy()) setConfirmation(null); }}>
            {confirmation && <DialogContent onCloseAutoFocus={(event) => {
                event.preventDefault();
                if (opener.current?.isConnected && !opener.current.disabled) opener.current.focus();
                else heading.current?.focus();
            }}>
                <DialogHeader>
                    <DialogTitle>{confirmation.action === "UNDO" ? "Undo past completion?" : "Record past completion?"}</DialogTitle>
                    <DialogDescription className="wrap-anywhere">{habit.name} · {formatDateDisplay(confirmation.date)}</DialogDescription>
                </DialogHeader>
                {mutation.error && <p role="alert" className="mt-3 text-sm text-danger">{mutation.error}</p>}
                <DialogFooter>
                    <Button variant="secondary" className="min-h-11" disabled={mutation.pending} onClick={() => setConfirmation(null)}>Cancel</Button>
                    <Button className="min-h-11" disabled={locked} onClick={() => correct(confirmation, true)}>
                        {mutation.pending ? "Saving…" : confirmation.action === "UNDO" ? "Confirm undo" : "Confirm completion"}
                    </Button>
                </DialogFooter>
            </DialogContent>}
        </Dialog>
    </Card>;
}
