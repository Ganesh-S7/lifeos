"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, LoadError, Select } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import type { GoalStatus } from "@/generated/prisma/enums";
import { goalApi, goalsPath, writeGoal } from "../api/goals";
import { useGoalMutation, useGoalResource } from "../hooks/use-goals";
import type { GoalMilestoneDto } from "../server/foundation-dto";
import type { GoalDetail } from "../server/goal-service";
import { goalProgress } from "../utils/goal-progress";
import { categoryLabel, GoalBadge, GoalProgress, isClosed, statusLabels, trackingLabels } from "./goal-display";
import { GoalForm } from "./goal-form";
import { GoalsLoading } from "./goals-page";

type Action = { type: "status" | "delete" | "add" } | { type: "edit" | "remove"; milestone: GoalMilestoneDto };
type Method = "POST" | "PATCH" | "PUT" | "DELETE";

export function GoalDetailPage({ id }: { id: string }) {
    const resource = useGoalResource<{ goal: GoalDetail }>(goalApi(id));
    return <div className="min-w-0 space-y-4">
        <Link href={goalsPath} className="inline-flex min-h-11 items-center text-sm text-primary underline">Back to goals</Link>
        {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} />
            : resource.data ? <GoalDetailContent key={JSON.stringify([resource.owner, id])} goal={resource.data.goal}
                refreshing={resource.refreshing} reload={resource.reload} onSaved={(goal) => resource.replace({ goal })} /> : <GoalsLoading />}
    </div>;
}

function GoalDetailContent({ goal, refreshing, reload, onSaved }: {
    goal: GoalDetail; refreshing: boolean; reload: () => void; onSaved: (goal: GoalDetail) => void;
}) {
    const router = useRouter();
    const id = useId();
    const mutation = useGoalMutation();
    const opener = useRef<HTMLElement | null>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const [action, setAction] = useState<Action | null>(null);
    const [status, setStatus] = useState(goal.status);
    const [conflict, setConflict] = useState(false);
    const [milestoneTitle, setMilestoneTitle] = useState("");
    const [issue, setIssue] = useState("");
    const api = goalApi(goal.id);
    const disabled = mutation.pending || refreshing;
    const closed = isClosed(goal.status);
    const completed = goal.milestones.filter((milestone) => milestone.isCompleted).length;
    const progress = goalProgress(goal, { total: goal.milestones.length, completed });

    function run(path: string, method: Method, data: object) {
        setConflict(false);
        void mutation.run((signal) => writeGoal<{ goal: GoalDetail } | { success: true }>(api + path, method,
            { ...data, expectedVersion: goal.version }, signal), (result) => {
            setAction(null);
            if ("goal" in result) onSaved(result.goal);
            else router.push(goalsPath);
        }, () => {
            setAction(null);
            setConflict(true);
            reload();
        });
    }

    function open(next: Action) {
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        mutation.clear();
        setConflict(false);
        setIssue("");
        setStatus(goal.status);
        setMilestoneTitle(next.type === "edit" ? next.milestone.title : "");
        setAction(next);
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (disabled || !action) return;
        if (action.type === "status") run("/status", "PUT", { status });
        else if (action.type === "delete") run("", "DELETE", { confirmDelete: true });
        else if (action.type === "remove") run("/milestones/" + encodeURIComponent(action.milestone.id), "DELETE", { confirmDelete: true });
        else {
            const title = milestoneTitle.trim();
            if (!title) { setIssue("Enter a milestone title."); return; }
            setIssue("");
            if (action.type === "edit") run("/milestones/" + encodeURIComponent(action.milestone.id), "PATCH", { title });
            else run("/milestones", "POST", { title, position: goal.milestones.length });
        }
    }

    function move(index: number, delta: -1 | 1) {
        const milestoneIds = goal.milestones.map(({ id }) => id);
        const other = index + delta;
        if (other < 0 || other >= milestoneIds.length) return;
        [milestoneIds[other], milestoneIds[index]] = [milestoneIds[index], milestoneIds[other]];
        run("/milestones/order", "PUT", { milestoneIds });
    }

    const dialogTitles = { status: "Change status", delete: "Delete goal?", add: "Add milestone", edit: "Edit milestone", remove: "Delete milestone?" };
    const deleting = action?.type === "delete" || action?.type === "remove";
    const statusOptions = (Object.keys(statusLabels) as GoalStatus[]).filter((value) => !closed || isClosed(value) || value === "IN_PROGRESS")
        .map((value) => ({ value, label: statusLabels[value] }));
    return <div className="min-w-0 space-y-4">
        <header className="flex flex-wrap justify-between gap-4">
            <div className="min-w-0">
                <h1 ref={heading} tabIndex={-1} className="wrap-break-word text-2xl font-semibold">{goal.title}</h1>
                <p className="mt-1 text-sm text-text-secondary">{[trackingLabels[goal.trackingType], categoryLabel(goal.category)].filter(Boolean).join(" · ")}</p>
                <div className="mt-2"><GoalBadge status={goal.status} /></div>
            </div>
            <div className="flex flex-wrap items-start gap-2">
                <GoalForm goal={goal} disabled={disabled} onSaved={onSaved} onConflict={reload} />
                <Button className="min-h-11" variant="outline" disabled={disabled} onClick={() => open({ type: "status" })}>Change status</Button>
                <Button className="min-h-11" variant="outline" disabled={disabled}
                    onClick={() => run("/status", "PUT", { status: closed ? "IN_PROGRESS" : "COMPLETED" })}>{closed ? "Reopen goal" : "Mark completed"}</Button>
                <Button className="min-h-11" variant="outline" disabled={disabled} onClick={() => open({ type: "delete" })}>Delete goal</Button>
            </div>
        </header>
        {refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing goal…</p>}
        {!action && (conflict || mutation.error) && <p role="alert" className="text-sm text-danger">{conflict ? "This goal changed. Review the refreshed details before trying again." : mutation.error}</p>}
        <Card className="min-w-0 space-y-3 p-4">
            <h2 className="font-semibold">Details</h2>
            {goal.description && <p className="whitespace-pre-wrap wrap-break-word text-sm">{goal.description}</p>}
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <div><dt className="text-text-secondary">Target date</dt><dd>{goal.targetDate ? formatDateDisplay(goal.targetDate) : "No target date"}</dd></div>
                <div><dt className="text-text-secondary">Created</dt><dd>{formatDateDisplay(new Date(goal.createdAt))}</dd></div>
                <div><dt className="text-text-secondary">Updated</dt><dd>{formatDateDisplay(new Date(goal.updatedAt))}</dd></div>
            </dl>
        </Card>
        {goal.trackingType === "MEASURABLE" && <Card className="min-w-0 space-y-3 p-4">
            <h2 className="font-semibold">Progress</h2>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div className="min-w-0"><dt className="text-text-secondary">Current value</dt><dd className="wrap-break-word">{goal.currentValue} {goal.unit}</dd></div>
                <div className="min-w-0"><dt className="text-text-secondary">Target value</dt><dd className="wrap-break-word">{goal.targetValue} {goal.unit}</dd></div>
            </dl>
            <GoalProgress progress={progress} />
        </Card>}
        {goal.trackingType === "MILESTONE" && <Card className="min-w-0 space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Milestones</h2>
                <Button className="min-h-11" variant="outline" disabled={disabled || goal.milestones.length >= 1000} onClick={() => open({ type: "add" })}>Add milestone</Button></div>
            {goal.milestones.length === 0 ? <p className="text-sm text-text-secondary">Add a milestone to start tracking progress.</p> : <>
                <p className="text-sm text-text-secondary">{completed} of {goal.milestones.length} milestones completed</p>
                <GoalProgress progress={progress} />
                <ol className="divide-y divide-border">
                    {goal.milestones.map((milestone, index) => <li key={milestone.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={milestone.isCompleted} disabled={disabled}
                                onChange={(event) => run("/milestones/" + encodeURIComponent(milestone.id), "PATCH", { isCompleted: event.target.checked })} />
                            <span className="min-w-0 wrap-break-word text-sm">{milestone.title}</span>
                        </label>
                        <div className="flex flex-wrap gap-1">
                            <Button className="min-h-11 min-w-11 px-2" variant="ghost" disabled={disabled || index === 0} aria-label={"Move " + milestone.title + " up"} onClick={() => move(index, -1)}>↑</Button>
                            <Button className="min-h-11 min-w-11 px-2" variant="ghost" disabled={disabled || index === goal.milestones.length - 1} aria-label={"Move " + milestone.title + " down"} onClick={() => move(index, 1)}>↓</Button>
                            <Button className="min-h-11 px-2" variant="ghost" disabled={disabled} aria-label={"Edit " + milestone.title} onClick={() => open({ type: "edit", milestone })}>Edit</Button>
                            <Button className="min-h-11 px-2" variant="ghost" disabled={disabled} aria-label={"Delete " + milestone.title} onClick={() => open({ type: "remove", milestone })}>Delete</Button>
                        </div>
                    </li>)}
                </ol>
            </>}
        </Card>}
        <Dialog open={Boolean(action)} onOpenChange={(next) => { if (!next && !mutation.busy()) setAction(null); }}>
            {action && <DialogContent onCloseAutoFocus={(event) => {
                event.preventDefault();
                if (opener.current?.isConnected && !opener.current.matches(":disabled")) opener.current.focus();
                else heading.current?.focus();
            }}>
                <DialogHeader><DialogTitle>{dialogTitles[action.type]}</DialogTitle>
                    <DialogDescription className="wrap-break-word">{action.type === "delete" ? "Permanently delete this goal and its milestones? Linked habits and their history will be kept."
                        : action.type === "remove" ? "Permanently remove this milestone from the checklist?"
                        : action.type === "status" ? "Choose a new status for this goal." : "Enter a title for the milestone."}</DialogDescription></DialogHeader>
                <form onSubmit={submit} className="mt-4 space-y-4">
                    {action.type === "status" && <Select id={id + "-status"} label="New status" options={statusOptions} value={status}
                        disabled={mutation.pending} onChange={(value) => { if (value) setStatus(value); }} />}
                    {(action.type === "add" || action.type === "edit") && <Input label="Milestone title" required maxLength={191} value={milestoneTitle}
                        disabled={mutation.pending} onChange={(event) => setMilestoneTitle(event.target.value)} />}
                    {(issue || mutation.error) && <p role="alert" className="text-sm text-danger">{issue || mutation.error}</p>}
                    <DialogFooter>
                        <Button className="min-h-11" variant="secondary" disabled={mutation.pending} onClick={() => setAction(null)}>Cancel</Button>
                        <Button className="min-h-11" variant={deleting ? "danger" : "primary"} type="submit" disabled={disabled}>
                            {mutation.pending ? "Saving…" : deleting ? "Confirm delete" : "Save"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>}
        </Dialog>
    </div>;
}
