"use client";

import { useRef, useState } from "react";
import { Ellipsis } from "lucide-react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui";
import { habitApi, writeHabit } from "../api/habits";
import { useGoalsHabitsMutation } from "../hooks/use-resource";
import type { HabitDetail } from "../server/habit-service";
import { HabitForm } from "./habit-form";

type Action = "PAUSE" | "RESUME" | "ARCHIVE" | "RESTORE";
const labels: Record<Action, string> = { PAUSE: "Pause", RESUME: "Resume", ARCHIVE: "Archive", RESTORE: "Restore" };

export function HabitActions({ habit, refreshing, onSaved, onDeleted, reload, compact = false }: {
    habit: HabitDetail; refreshing?: boolean; onSaved: (habit: HabitDetail) => void; onDeleted: () => void; reload: () => void; compact?: boolean;
}) {
    const [confirm, setConfirm] = useState(false);
    const [editing, setEditing] = useState(false);
    const [conflict, setConflict] = useState(false);
    const menu = useRef<HTMLButtonElement>(null);
    const openingDialog = useRef(false);
    const mutation = useGoalsHabitsMutation();
    const state = habit.current?.lifecycleState;
    const actions: Action[] = state === "ACTIVE" ? ["PAUSE", "ARCHIVE"]
        : state === "PAUSED" ? ["RESUME", "ARCHIVE"] : state === "ARCHIVED" ? ["RESTORE"] : [];
    const disabled = mutation.pending || refreshing;
    const api = habitApi(habit.id);

    function focusMenu(event: Event) {
        event.preventDefault();
        menu.current?.focus();
    }

    function confirmDelete(open: boolean) {
        if (mutation.busy()) return;
        setConflict(false);
        mutation.clear();
        setConfirm(open);
    }

    function run(action: Action | "DELETE") {
        setConflict(false);
        const deleting = action === "DELETE";
        const body = deleting ? { confirmDelete: true } : { action };
        void mutation.run(
            (signal) => writeHabit<{ habit: HabitDetail } | { success: true }>(deleting ? api : api + "/lifecycle",
                deleting ? "DELETE" : "PUT", { ...body, expectedVersion: habit.version }, signal),
            (result) => {
                setConfirm(false);
                if ("habit" in result) onSaved(result.habit);
                else onDeleted();
            },
            (error) => {
                if (error.code !== "CONCURRENT_MODIFICATION") return;
                setConfirm(false);
                setConflict(true);
                reload();
            },
        );
    }

    return <div className={compact ? "contents" : "min-w-0 space-y-2"}>
        <div className="flex flex-wrap gap-2">
            {compact && <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                    <Button ref={menu} aria-label={"Actions for " + habit.name} variant="ghost" className="size-11 min-h-11 p-0" disabled={disabled}>
                        <Ellipsis aria-hidden="true" className="size-5" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
                    if (openingDialog.current) { event.preventDefault(); openingDialog.current = false; }
                }}>
                    <DropdownMenuItem onSelect={() => { openingDialog.current = true; setEditing(true); }}>Edit habit</DropdownMenuItem>
                    {actions.map((action) => <DropdownMenuItem key={action} onSelect={() => run(action)}>{labels[action]}</DropdownMenuItem>)}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-danger" onSelect={() => { openingDialog.current = true; confirmDelete(true); }}>Delete habit</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>}
            <HabitForm habit={habit} disabled={disabled} onSaved={(saved) => {
                mutation.clear(); setConflict(false); onSaved(saved);
            }} onConflict={reload} control={compact ? { open: editing, onOpenChange: setEditing, onCloseAutoFocus: focusMenu } : undefined} />
            {!compact && actions.map((action) => <Button key={action} className="min-h-11" variant="outline" disabled={disabled}
                onClick={() => run(action)}>{labels[action]}</Button>)}
            <Dialog open={confirm} onOpenChange={confirmDelete}>
                {!compact && <DialogTrigger asChild><Button className="min-h-11" variant="outline" disabled={disabled}>Delete habit</Button></DialogTrigger>}
                <DialogContent onCloseAutoFocus={compact ? focusMenu : undefined}>
                    <DialogHeader><DialogTitle>Delete habit?</DialogTitle>
                        <DialogDescription className="wrap-anywhere">Permanently delete {habit.name} and its schedule and completion history? Any linked goal will be kept.</DialogDescription></DialogHeader>
                    {mutation.error && <p className="mt-3 text-sm text-danger" role="alert">{mutation.error}</p>}
                    <DialogFooter>
                        <Button className="min-h-11" variant="secondary" disabled={mutation.pending} onClick={() => setConfirm(false)}>Cancel</Button>
                        <Button className="min-h-11" variant="danger" disabled={disabled} onClick={() => run("DELETE")}>
                            {mutation.pending ? "Deleting…" : "Confirm delete"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
        {!confirm && (conflict || mutation.error) && <p className="col-span-full wrap-anywhere text-sm text-danger" role="alert">
            {conflict ? "This habit changed. Review the refreshed details before trying again." : mutation.error}
        </p>}
    </div>;
}
