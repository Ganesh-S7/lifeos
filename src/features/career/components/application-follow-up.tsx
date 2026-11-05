"use client";

import { useId, useState, type FormEvent } from "react";
import { Button, Card, DatePicker, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input } from "@/components/ui";
import { formatDateDisplay, formatDateValue, parseDateValue } from "@/lib/utils/date";
import { CareerApiError } from "../api/career-api";
import { saveFollowUp } from "../api/follow-up-api";
import { useCareerMutation } from "../hooks/use-career-request";
import { careerFollowUpSaveSchema } from "../schemas/follow-up-schema";

export type FollowUpApplication = {
    id: string; company: string; role: string; nextFollowUpOn: string | null;
    followUpNote: string | null; updatedAt: string; archivedAt: string | null;
};
export type FollowUpChange = "saved" | "completed" | "cleared" | "conflict";
export const followUpMessages: Record<FollowUpChange, string> = {
    saved: "Follow-up scheduled.", completed: "Pending follow-up completed and cleared. No completion history is stored.",
    cleared: "Pending follow-up cleared.", conflict: "The application changed. The latest data is being refreshed; review it before trying again.",
};

function FollowUpEditor({ application, action, onClose, onChanged }: {
    application: FollowUpApplication; action: "edit" | "complete" | "clear";
    onClose: () => void; onChanged: (change: FollowUpChange) => void;
}) {
    const id = useId();
    const [date, setDate] = useState(() => application.nextFollowUpOn ? parseDateValue(application.nextFollowUpOn) : null);
    const [note, setNote] = useState(application.followUpNote ?? "");
    const [validation, setValidation] = useState("");
    const mutation = useCareerMutation();
    const title = action === "edit" ? (application.nextFollowUpOn ? "Edit follow-up" : "Schedule follow-up") : action === "complete" ? "Complete follow-up?" : "Clear follow-up?";
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (mutation.isPending()) return;
        const input = action === "edit" ? careerFollowUpSaveSchema.safeParse({
            nextFollowUpOn: date ? formatDateValue(date) : "", followUpNote: note || null, expectedUpdatedAt: application.updatedAt,
        }) : { success: true as const, data: { expectedUpdatedAt: application.updatedAt } };
        if (!input.success) { setValidation("Choose a valid follow-up date and keep the note under 10,000 characters."); return; }
        setValidation("");
        void mutation.run((signal) => saveFollowUp(application.id, input.data, signal), () => {
            onClose(); onChanged(action === "edit" ? "saved" : action === "complete" ? "completed" : "cleared");
        }, (error) => {
            if (error instanceof CareerApiError && error.status === 409) { onClose(); onChanged("conflict"); }
        });
    }
    return <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending()) onClose(); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <DialogHeader><DialogTitle>{title}</DialogTitle>
                <DialogDescription className="wrap-break-word">{application.role} at {application.company}.
                    {action !== "edit" && " This clears the pending date and note. Completion history is not stored."}
                </DialogDescription></DialogHeader>
            <form onSubmit={submit} className="mt-4 space-y-4" aria-label={title}>
                {action === "edit" && <>
                    <DatePicker id={`${id}-date`} label="Follow-up date" value={date} onChange={setDate} triggerClassName="h-11 sm:h-10" />
                    <Input id={`${id}-note`} label="Follow-up note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={10_000} />
                </>}
                {(validation || mutation.error) && <p role="alert" className="text-sm text-danger">{validation || mutation.error}</p>}
                <DialogFooter>
                    <Button type="button" variant="secondary" disabled={mutation.pending} onClick={onClose}>Cancel</Button>
                    <Button type="submit" disabled={mutation.pending}>{mutation.pending ? "Saving…" : action === "edit" ? "Save follow-up" : action === "complete" ? "Mark completed" : "Clear follow-up"}</Button>
                </DialogFooter>
            </form>
        </DialogContent>
    </Dialog>;
}

export function FollowUpActions({ application, disabled = false, onChanged }: {
    application: FollowUpApplication; disabled?: boolean; onChanged: (change: FollowUpChange) => void;
}) {
    const [action, setAction] = useState<"edit" | "complete" | "clear" | null>(null);
    const readOnly = disabled || Boolean(application.archivedAt);
    return <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={readOnly} onClick={() => setAction("edit")}>{application.nextFollowUpOn ? "Edit follow-up" : "Schedule follow-up"}</Button>
        {application.nextFollowUpOn && <>
            <Button variant="outline" disabled={readOnly} onClick={() => setAction("complete")}>Mark completed</Button>
            <Button variant="outline" disabled={readOnly} onClick={() => setAction("clear")}>Clear follow-up</Button>
        </>}
        {action && <FollowUpEditor key={`${application.id}-${application.updatedAt}-${action}`} application={application} action={action}
            onClose={() => setAction(null)} onChanged={onChanged} />}
    </div>;
}

export function ApplicationFollowUp({ application, disabled, onChanged }: {
    application: FollowUpApplication; disabled: boolean; onChanged: (change: FollowUpChange) => void;
}) {
    return <Card className="min-w-0 space-y-3 p-4 sm:p-5">
        <h2 className="font-semibold">Follow-up</h2>
        {application.nextFollowUpOn ? <time dateTime={application.nextFollowUpOn} className="block text-sm">Next follow-up date: {formatDateDisplay(application.nextFollowUpOn)}</time>
            : <p className="text-sm text-text-secondary">No pending follow-up.</p>}
        {application.followUpNote && <p className="wrap-break-word whitespace-pre-wrap text-sm">{application.followUpNote}</p>}
        {application.archivedAt && <p className="text-sm text-text-secondary">Restore this application to manage its follow-up.</p>}
        <FollowUpActions application={application} disabled={disabled} onChanged={onChanged} />
    </Card>;
}
