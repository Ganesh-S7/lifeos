"use client";

import { useId, useState, type ComponentProps, type FormEvent } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, Input, Select } from "@/components/ui";
import type { GoalsHabitsCategory, HabitFrequencyType } from "@/generated/prisma/enums";
import { habitApi, habitsApi, writeHabit } from "../api/habits";
import { useGoalsHabitsMutation } from "../hooks/use-resource";
import { habitCreateSchema, habitUpdateSchema } from "../schemas/foundation-schema";
import type { HabitDetail } from "../server/habit-service";
import { categoryOptions } from "./goal-display";
import { frequencyLabels, PendingTarget, weekdays } from "./habit-display";
import { HabitGoalPicker } from "./habit-goal-picker";

type FormProps = { habit?: HabitDetail; disabled?: boolean; triggerLabel?: string; onSaved: (habit: HabitDetail) => void; onConflict?: () => void;
    control?: { open: boolean; onOpenChange: (open: boolean) => void; onCloseAutoFocus: ComponentProps<typeof DialogContent>["onCloseAutoFocus"] };
};
const frequencyOptions = (Object.keys(frequencyLabels) as HabitFrequencyType[]).map((value) => ({ value, label: frequencyLabels[value] }));

export function HabitForm(props: FormProps) {
    const [internalOpen, setInternalOpen] = useState(false);
    const open = props.control?.open ?? internalOpen;
    const setOpen = props.control?.onOpenChange ?? setInternalOpen;
    const mutation = useGoalsHabitsMutation();

    return <Dialog open={open} onOpenChange={(next) => {
        if (mutation.busy()) return;
        mutation.clear();
        setOpen(next);
    }}>
        {!props.control && <DialogTrigger asChild>
            <Button className="min-h-11" disabled={props.disabled} variant={props.habit ? "secondary" : "primary"}>
                {props.triggerLabel ?? (props.habit ? "Edit habit" : "Create habit")}
            </Button>
        </DialogTrigger>}
        {open && <HabitFields {...props} mutation={mutation} close={() => { mutation.clear(); setOpen(false); }} />}
    </Dialog>;
}

function HabitFields({ habit, onSaved, onConflict, mutation, close, control }: FormProps & {
    mutation: ReturnType<typeof useGoalsHabitsMutation>; close: () => void;
}) {
    const id = useId();
    const [original] = useState(habit);
    const initialSchedule = original?.pending ?? original?.current;
    const [type, setType] = useState<HabitFrequencyType | null>(initialSchedule?.frequencyType ?? null);
    const [days, setDays] = useState(initialSchedule?.selectedWeekdays ?? []);
    const [target, setTarget] = useState(String(initialSchedule?.weeklyTarget ?? ""));
    const [category, setCategory] = useState<GoalsHabitsCategory | "NONE">(original?.category ?? "NONE");
    const [goal, setGoal] = useState(original?.linkedGoal ?? null);
    const [issue, setIssue] = useState("");
    const [stale, setStale] = useState(false);
    const canSchedule = !original || Boolean(initialSchedule);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (stale || mutation.busy()) return;
        const form = new FormData(event.currentTarget);
        const selectedWeekdays = type === "SELECTED_DAYS" ? [...days].sort((a, b) => a - b) : [];
        const weeklyTarget = type === "WEEKLY_TARGET" ? Number(target) : null;
        const unchanged = initialSchedule && initialSchedule.frequencyType === type &&
            initialSchedule.selectedWeekdays.join() === selectedWeekdays.join() && initialSchedule.weeklyTarget === weeklyTarget;
        const fields = {
            name: String(form.get("name") ?? "").trim(),
            description: String(form.get("description") ?? "").trim() || null,
            category: category === "NONE" ? null : category,
            ...(original && (goal?.id ?? null) === original.goalId ? {} : { goalId: goal?.id ?? null }),
            ...(canSchedule && !unchanged ? { schedule: { frequencyType: type, selectedWeekdays, weeklyTarget } } : {}),
        };
        const parsed = original ? habitUpdateSchema.safeParse({ ...fields, expectedVersion: original.version }) : habitCreateSchema.safeParse(fields);
        if (!parsed.success) {
            setIssue(!type && canSchedule ? "Choose a frequency." : type === "SELECTED_DAYS" && !days.length ? "Choose at least one weekday."
                : parsed.error.issues[0]?.message ?? "Check the habit details.");
            return;
        }
        setIssue("");
        void mutation.run(
            (signal) => writeHabit<{ habit: HabitDetail }>(original ? habitApi(original.id) : habitsApi, original ? "PATCH" : "POST", parsed.data, signal),
            ({ habit }) => { close(); onSaved(habit); },
            (error) => {
                if (error.code !== "CONCURRENT_MODIFICATION") return;
                setStale(true);
                onConflict?.();
            },
        );
    }

    return <DialogContent className="max-w-xl" onCloseAutoFocus={control?.onCloseAutoFocus}>
        <DialogHeader>
            <DialogTitle>{original ? "Edit habit" : "Create habit"}</DialogTitle>
            <DialogDescription>{original ? "Update this habit and its schedule." : "Choose when you want to practise this habit."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="mt-4 space-y-4">
            <fieldset className="min-w-0 space-y-3" disabled={mutation.pending}>
                <Input name="name" label="Name" required maxLength={191} defaultValue={original?.name} />
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <Select id={id + "-category"} label="Category" value={category} onChange={(value) => setCategory(value ?? "NONE")}
                        options={[{ value: "NONE", label: "No category" }, ...categoryOptions]} disabled={mutation.pending} />
                    <HabitGoalPicker id={id + "-goal"} value={goal} onChange={setGoal} disabled={mutation.pending} />
                </div>
                <div>
                    <label htmlFor={id + "-description"} className="mb-1 block text-sm font-medium">Description</label>
                    <textarea id={id + "-description"} name="description" rows={2} maxLength={10000} defaultValue={original?.description ?? ""}
                        className="w-full rounded-md border border-border bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-primary" />
                </div>
                {canSchedule ? <Select id={id + "-frequency"} label="Frequency" required options={frequencyOptions}
                    defaultValue={initialSchedule?.frequencyType} onChange={setType} disabled={mutation.pending} />
                    : <p className="text-sm text-text-secondary">Schedule editing is available when the habit has an effective schedule today.</p>}
                {type === "SELECTED_DAYS" && <fieldset className="min-w-0">
                    <legend className="text-sm font-medium">Weekdays</legend>
                    <div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-4">
                        {weekdays.map((day, index) => <label key={day} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-md px-1 text-sm hover:bg-surface-hover">
                            <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={days.includes(index + 1)}
                                onChange={(event) => setDays(event.target.checked ? [...days, index + 1] : days.filter((value) => value !== index + 1))} />
                            <span>{day}</span>
                        </label>)}
                    </div>
                </fieldset>}
                {type === "WEEKLY_TARGET" && <>
                    <Input name="weeklyTarget" label="Times per week" type="number" min={1} max={7} step={1} required value={target}
                        onChange={(event) => setTarget(event.target.value)} />
                    {original?.current?.frequencyType === "WEEKLY_TARGET" && <p className="text-xs text-text-secondary">
                        Changes to the weekly target take effect next Monday. To cancel a pending change, enter the current target of {original.current.weeklyTarget}.
                    </p>}
                </>}
                <PendingTarget pending={original?.pending ?? null} />
            </fieldset>
            {(issue || mutation.error) && <p role="alert" className="text-sm text-danger">
                {issue || (stale ? "This habit changed. Close and reopen the editor to use the latest version." : mutation.error)}
            </p>}
            <DialogFooter>
                <Button variant="secondary" className="min-h-11" disabled={mutation.pending} onClick={close}>Cancel</Button>
                <Button type="submit" className="min-h-11" disabled={mutation.pending || stale}>{mutation.pending ? "Saving…" : "Save habit"}</Button>
            </DialogFooter>
        </form>
    </DialogContent>;
}
