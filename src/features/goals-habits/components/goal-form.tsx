"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button, DatePicker, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, Input, Select } from "@/components/ui";
import { formatDateValue, parseDateValue } from "@/lib/utils/date";
import type { GoalTrackingType, GoalsHabitsCategory } from "@/generated/prisma/enums";
import { goalApi, goalsApi, writeGoal } from "../api/goals";
import { useGoalMutation } from "../hooks/use-goals";
import { goalCreateSchema, goalUpdateSchema } from "../schemas/foundation-schema";
import type { GoalDetail } from "../server/goal-service";
import { categoryOptions, trackingLabels } from "./goal-display";

type FormProps = { goal?: GoalDetail; disabled?: boolean; triggerLabel?: string; onSaved: (goal: GoalDetail) => void; onConflict?: () => void };
const trackingDescriptions = {
    OUTCOME: "Reach a defined result.",
    MEASURABLE: "Work toward a numeric target.",
    MILESTONE: "Check off steps along the way.",
};
const trackingOptions = Object.keys(trackingLabels) as GoalTrackingType[];

export function GoalForm(props: FormProps) {
    const [open, setOpen] = useState(false);
    const mutation = useGoalMutation();
    return <Dialog open={open} onOpenChange={(next) => {
        if (mutation.busy()) return;
        mutation.clear();
        setOpen(next);
    }}>
        <DialogTrigger asChild>
            <Button className="min-h-11" disabled={props.disabled} variant={props.goal ? "secondary" : "primary"}>
                {props.triggerLabel ?? (props.goal ? "Edit goal" : "Create goal")}
            </Button>
        </DialogTrigger>
        {open && <GoalFields {...props} mutation={mutation} close={() => setOpen(false)} />}
    </Dialog>;
}

function GoalFields({ goal, onSaved, onConflict, mutation, close }: FormProps & {
    mutation: ReturnType<typeof useGoalMutation>; close: () => void;
}) {
    const id = useId();
    const nextMilestone = useRef(0);
    const [original] = useState(goal);
    const [type, setType] = useState<GoalTrackingType | null>(original?.trackingType ?? null);
    const [category, setCategory] = useState<GoalsHabitsCategory | "NONE">(original?.category ?? "NONE");
    const [targetDate, setTargetDate] = useState<Date | null>(original?.targetDate ? parseDateValue(original.targetDate) : null);
    const [milestones, setMilestones] = useState<{ id: number; title: string }[]>([]);
    const [issue, setIssue] = useState("");
    const [stale, setStale] = useState(false);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (stale || mutation.busy()) return;
        const form = new FormData(event.currentTarget);
        const text = (key: string) => String(form.get(key) ?? "").trim();
        const fields = {
            title: text("title"), category: category === "NONE" ? null : category, description: text("description") || null,
            targetDate: targetDate ? formatDateValue(targetDate) : null,
            ...(type === "MEASURABLE" ? { currentValue: text("currentValue") || "0", targetValue: text("targetValue"), unit: text("unit") } : {}),
        };
        const parsed = original ? goalUpdateSchema.safeParse({ ...fields, expectedVersion: original.version })
            : goalCreateSchema.safeParse({ ...fields, trackingType: type,
                ...(type === "MILESTONE" ? { milestones: milestones.map(({ title }) => title) } : {}) });
        if (!parsed.success) {
            const first = parsed.error.issues[0];
            setIssue(first.path[0] === "trackingType" ? "Choose a tracking type."
                : first.path[0] === "milestones" ? "Enter a title for each milestone or remove the empty row."
                : first.path[0] === "targetValue" ? "Enter a positive target with up to two decimal places."
                : first.path[0] === "unit" ? "Enter a unit for this goal." : first.message);
            return;
        }
        setIssue("");
        void mutation.run(
            (signal) => writeGoal<{ goal: GoalDetail }>(original ? goalApi(original.id) : goalsApi, original ? "PATCH" : "POST", parsed.data, signal),
            ({ goal }) => { close(); onSaved(goal); },
            () => { setStale(true); onConflict?.(); },
        );
    }

    return <DialogContent className="max-w-2xl bg-surface-elevated p-4 sm:p-6">
        <DialogHeader>
            <DialogTitle className="text-xl">{original ? "Edit goal" : "Create goal"}</DialogTitle>
            <DialogDescription>{original ? "Update the details for this goal." : "Name your goal and decide how you’ll track it."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="mt-4 space-y-4">
            <fieldset disabled={mutation.pending} className="min-w-0 space-y-4">
                <Input name="title" label="Goal title" required maxLength={191} defaultValue={original?.title} />
                {original ? <p className="rounded-lg bg-surface-subtle/55 px-3 py-2 text-sm text-text-secondary">
                    Tracking type <span className="ml-1 font-medium text-text-primary">{trackingLabels[original.trackingType]}</span>
                </p> : <fieldset className="min-w-0">
                    <legend className="mb-2 text-sm font-semibold">Tracking type</legend>
                    <div className="grid gap-2 sm:grid-cols-3">
                        {trackingOptions.map((value) => <label key={value} className="flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border border-border p-2.5 text-sm hover:bg-surface-hover has-checked:border-primary has-checked:bg-primary-subtle">
                            <input type="radio" name="trackingType" value={value} checked={type === value} required
                                onChange={() => setType(value)} className="mt-0.5 size-4 shrink-0 accent-primary" />
                            <span><span className="block font-medium">{trackingLabels[value]}</span>
                                <span className="block text-xs text-text-secondary">{trackingDescriptions[value]}</span></span>
                        </label>)}
                    </div>
                </fieldset>}
                <fieldset className="min-w-0 rounded-xl bg-surface-subtle/55 p-3">
                    <legend className="px-1 text-sm font-semibold">Goal details</legend>
                    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <Select id={id + "-category"} label="Category" options={[{ value: "NONE", label: "No category" }, ...categoryOptions]}
                        value={category} onChange={(value) => setCategory(value ?? "NONE")} />
                    <div className="min-w-0">
                        <DatePicker id={id + "-target"} label="Target date" value={targetDate} onChange={setTargetDate} disabled={mutation.pending} />
                        {targetDate && <Button className="min-h-11" variant="ghost" onClick={() => setTargetDate(null)}>Clear target date</Button>}
                    </div>
                </div>
                <div className="mt-3">
                    <label htmlFor={id + "-description"} className="mb-1 block text-sm font-medium">Description</label>
                    <textarea id={id + "-description"} name="description" rows={3} maxLength={10000} defaultValue={original?.description ?? ""}
                        className="w-full rounded-md border border-border bg-surface px-3 py-2 focus-visible:outline-2 focus-visible:outline-primary" />
                </div>
                </fieldset>
                <fieldset hidden={type !== "MEASURABLE"} className="min-w-0 rounded-xl bg-surface-subtle/55 p-3">
                    <legend className="px-1 text-sm font-semibold">Measurement</legend>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <Input name="currentValue" label="Current value" inputMode="decimal" defaultValue={original?.currentValue ?? "0"} />
                        <Input name="targetValue" label="Target value" inputMode="decimal" defaultValue={original?.targetValue ?? ""} required={type === "MEASURABLE"} />
                        <Input name="unit" label="Unit" maxLength={191} defaultValue={original?.unit ?? ""} required={type === "MEASURABLE"} />
                    </div>
                </fieldset>
                {type === "MILESTONE" && !original && <fieldset className="min-w-0 space-y-2 rounded-xl bg-surface-subtle/55 p-3">
                    <legend className="px-1 text-sm font-semibold">Milestones</legend>
                    <p className="text-sm text-text-secondary">Progress appears after you add a milestone. You can add them later.</p>
                    {milestones.map((item, index) => <div key={item.id} className="flex items-end gap-2">
                        <div className="min-w-0 flex-1"><Input label={"Milestone " + (index + 1)} required maxLength={191} value={item.title}
                            onChange={(event) => setMilestones((items) => items.map((row) => row.id === item.id ? { ...row, title: event.target.value } : row))} /></div>
                        <Button variant="outline" className="min-h-11 px-2" aria-label={"Remove milestone " + (index + 1)}
                            onClick={() => setMilestones((items) => items.filter((row) => row.id !== item.id))}>Remove</Button>
                    </div>)}
                    <Button variant="outline" className="min-h-11" disabled={milestones.length >= 1000}
                        onClick={() => { const row = { id: nextMilestone.current++, title: "" }; setMilestones((items) => [...items, row]); }}>Add milestone</Button>
                </fieldset>}
            </fieldset>
            {(issue || mutation.error) && <p role="alert" className="text-sm text-danger">{issue || (stale ? "This goal changed. Close and reopen the editor to use the latest version." : mutation.error)}</p>}
            <DialogFooter>
                <Button variant="secondary" className="min-h-11" disabled={mutation.pending} onClick={close}>Cancel</Button>
                <Button type="submit" className="min-h-11" disabled={mutation.pending || stale}>{mutation.pending ? "Saving…" : "Save goal"}</Button>
            </DialogFooter>
        </form>
    </DialogContent>;
}
