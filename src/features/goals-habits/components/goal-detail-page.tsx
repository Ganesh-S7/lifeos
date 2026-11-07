"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Ellipsis, ListChecks, Plus } from "lucide-react";
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Input, LoadError, Select } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import type { GoalStatus } from "@/generated/prisma/enums";
import { goalApi, goalsPath, writeGoal } from "../api/goals";
import { useGoalMutation, useGoalResource } from "../hooks/use-goals";
import { measurableDecimalSchema } from "../schemas/foundation-schema";
import type { GoalMilestoneDto } from "../server/foundation-dto";
import type { GoalDetail } from "../server/goal-service";
import { goalProgress } from "../utils/goal-progress";
import { GoalBadge, GoalProgress, isClosed, statusLabels } from "./goal-display";
import { GoalIdentity, GoalTargetDate, MeasurableProgress } from "./goal-card";
import { GoalForm } from "./goal-form";
import { GoalsLoading } from "./goals-page";

type Action = { type: "status" | "delete" | "add" | "progress" } | { type: "edit" | "remove"; milestone: GoalMilestoneDto };
type Method = "POST" | "PATCH" | "PUT" | "DELETE";

export function GoalDetailPage({ id }: { id: string }) {
    const resource = useGoalResource<{ goal: GoalDetail }>(goalApi(id));
    return <div className="min-w-0 space-y-4">
        <Link href={goalsPath} className="inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-sm font-medium text-text-secondary hover:bg-surface-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
            <ArrowLeft aria-hidden="true" className="size-4" />Back to goals
        </Link>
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
    const menu = useRef<HTMLButtonElement>(null);
    const openingDialog = useRef(false);
    const [action, setAction] = useState<Action | null>(null);
    const [status, setStatus] = useState(goal.status);
    const [conflict, setConflict] = useState(false);
    const [milestoneTitle, setMilestoneTitle] = useState("");
    const [currentValue, setCurrentValue] = useState("");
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

    function open(next: Action, trigger?: HTMLElement | null) {
        opener.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
        mutation.clear();
        setConflict(false);
        setIssue("");
        setStatus(goal.status);
        setMilestoneTitle(next.type === "edit" ? next.milestone.title : "");
        if (next.type === "progress") setCurrentValue(goal.currentValue ?? "0.00");
        setAction(next);
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (disabled || !action) return;
        if (action.type === "status") run("/status", "PUT", { status });
        else if (action.type === "progress") {
            const value = measurableDecimalSchema.safeParse(currentValue.trim());
            if (!value.success) { setIssue(value.error.issues[0].message); return; }
            setIssue("");
            run("", "PATCH", { currentValue: value.data });
        }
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

    const dialogTitles = { status: "Change status", delete: "Delete goal?", add: "Add milestone", edit: "Edit milestone", remove: "Delete milestone?", progress: "Edit progress" };
    const deleting = action?.type === "delete" || action?.type === "remove";
    const statusOptions = (Object.keys(statusLabels) as GoalStatus[]).filter((value) => !closed || isClosed(value) || value === "IN_PROGRESS")
        .map((value) => ({ value, label: statusLabels[value] }));
    return <div className="min-w-0 space-y-4">
        <header className="rounded-2xl border border-border bg-surface-elevated p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <GoalIdentity goal={goal} />
                <div className="flex items-center gap-2">
                <GoalForm goal={goal} disabled={disabled} onSaved={onSaved} onConflict={reload} />
                <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                        <Button ref={menu} aria-label="Goal actions" variant="outline" className="size-11 min-h-11 p-0" disabled={disabled}>
                            <Ellipsis aria-hidden="true" className="size-5" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                        if (openingDialog.current) { event.preventDefault(); openingDialog.current = false; }
                    }}>
                        <DropdownMenuItem onSelect={() => { openingDialog.current = true; open({ type: "status" }, menu.current); }}>Change status</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => run("/status", "PUT", { status: closed ? "IN_PROGRESS" : "COMPLETED" })}>
                            {closed ? "Reopen goal" : "Mark completed"}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-danger" onSelect={() => { openingDialog.current = true; open({ type: "delete" }, menu.current); }}>Delete goal</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
                </div>
            </div>
            <h1 ref={heading} tabIndex={-1} className="mt-4 wrap-anywhere text-2xl font-semibold tracking-tight sm:text-3xl">{goal.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <GoalBadge status={goal.status} />
                {goal.targetDate && <GoalTargetDate date={goal.targetDate} />}
            </div>
        </header>
        {refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing goal…</p>}
        {!action && (conflict || mutation.error) && <p role="alert" className="text-sm text-danger">{conflict ? "This goal changed. Review the refreshed details before trying again." : mutation.error}</p>}
        {goal.trackingType === "MEASURABLE" && <Card className="min-w-0 space-y-4 rounded-2xl bg-surface-elevated p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="text-lg font-semibold tracking-tight">Progress</h2>
                    <p className="text-xs text-text-secondary">Track your current value against the target.</p></div>
                <Button className="min-h-11" variant="outline" disabled={disabled}
                    onClick={(event) => open({ type: "progress" }, event.currentTarget)}>Edit progress</Button>
            </div>
            <MeasurableProgress goal={goal} progress={progress} detail />
        </Card>}
        {goal.trackingType === "MILESTONE" && <Card className="min-w-0 space-y-3 rounded-2xl bg-surface-elevated p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                <ListChecks aria-hidden="true" className="size-5 text-primary" />Milestones</h2>
                <Button className="min-h-11" variant="outline" disabled={disabled || goal.milestones.length >= 1000}
                    onClick={(event) => open({ type: "add" }, event.currentTarget)}><Plus aria-hidden="true" className="size-4" />Add milestone</Button></div>
            {goal.milestones.length === 0 ? <p className="text-sm text-text-secondary">Add a milestone to start tracking progress.</p> : <>
                <p className="text-sm text-text-secondary">{completed} of {goal.milestones.length} milestones completed</p>
                <GoalProgress progress={progress} prominent />
                <ol className="space-y-1.5">
                    {goal.milestones.map((milestone, index) => <li key={milestone.id} className="flex flex-wrap items-center justify-between gap-x-2 rounded-lg bg-surface-subtle/50 px-2 py-0.5">
                        <label className="flex min-h-11 min-w-0 basis-full cursor-pointer items-center gap-2 rounded-md px-1.5 hover:bg-surface-hover sm:flex-1">
                            <input type="checkbox" className="size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" checked={milestone.isCompleted} disabled={disabled}
                                onChange={(event) => run("/milestones/" + encodeURIComponent(milestone.id), "PATCH", { isCompleted: event.target.checked })} />
                            <span className={`min-w-0 wrap-anywhere text-sm font-medium ${milestone.isCompleted ? "text-text-secondary line-through" : ""}`}>{milestone.title}</span>
                        </label>
                        <div className="flex flex-wrap gap-1">
                            <Button className="min-h-11 min-w-11 px-2" variant="ghost" disabled={disabled || index === 0} aria-label={"Move " + milestone.title + " up"} onClick={() => move(index, -1)}><ArrowUp aria-hidden="true" className="size-4" /></Button>
                            <Button className="min-h-11 min-w-11 px-2" variant="ghost" disabled={disabled || index === goal.milestones.length - 1} aria-label={"Move " + milestone.title + " down"} onClick={() => move(index, 1)}><ArrowDown aria-hidden="true" className="size-4" /></Button>
                            <Button className="min-h-11 px-2" variant="ghost" disabled={disabled} aria-label={"Edit " + milestone.title} onClick={() => open({ type: "edit", milestone })}>Edit</Button>
                            <Button className="min-h-11 px-2" variant="ghost" disabled={disabled} aria-label={"Delete " + milestone.title} onClick={() => open({ type: "remove", milestone })}>Delete</Button>
                        </div>
                    </li>)}
                </ol>
            </>}
        </Card>}
        <Card className="min-w-0 space-y-3 rounded-2xl bg-surface-elevated p-4 sm:p-6">
            <h2 className="text-lg font-semibold tracking-tight">{goal.trackingType === "OUTCOME" ? "About this goal" : "Details"}</h2>
            <p className="whitespace-pre-wrap wrap-anywhere text-sm text-text-secondary">{goal.description || "No description added yet."}</p>
            <dl className="grid gap-3 border-t border-border-subtle pt-3 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-text-secondary">Target date</dt><dd>{goal.targetDate ? formatDateDisplay(goal.targetDate) : "No target date"}</dd></div>
                <div><dt className="text-xs text-text-secondary">Created</dt><dd>{formatDateDisplay(new Date(goal.createdAt))}</dd></div>
                <div><dt className="text-xs text-text-secondary">Updated</dt><dd>{formatDateDisplay(new Date(goal.updatedAt))}</dd></div>
            </dl>
        </Card>
        <Dialog open={Boolean(action)} onOpenChange={(next) => { if (!next && !mutation.busy()) setAction(null); }}>
            {action && <DialogContent onCloseAutoFocus={(event) => {
                event.preventDefault();
                if (opener.current?.isConnected && !opener.current.matches(":disabled")) opener.current.focus();
                else heading.current?.focus();
            }}>
                <DialogHeader><DialogTitle>{dialogTitles[action.type]}</DialogTitle>
                    <DialogDescription className="wrap-break-word">{action.type === "delete" ? "Permanently delete this goal and its milestones? Linked habits and their history will be kept."
                        : action.type === "remove" ? "Permanently remove this milestone from the checklist?"
                        : action.type === "status" ? "Choose a new status for this goal."
                        : action.type === "progress" ? "Update the current value without changing your target."
                        : "Enter a title for the milestone."}</DialogDescription></DialogHeader>
                <form onSubmit={submit} className="mt-4 space-y-4">
                    {action.type === "status" && <Select id={id + "-status"} label="New status" options={statusOptions} value={status}
                        disabled={mutation.pending} onChange={(value) => { if (value) setStatus(value); }} />}
                    {action.type === "progress" && <Input id={id + "-progress"} label="Current value" required inputMode="decimal" value={currentValue}
                        disabled={mutation.pending} onChange={(event) => setCurrentValue(event.target.value)} />}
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
