"use client";

import { useId, useState } from "react";
import {
    Button, Dialog, DialogContent, DialogDescription, DialogFooter,
    DialogHeader, DialogTitle, DialogTrigger, Select,
} from "@/components/ui";
import type { CareerApplicationStatus } from "@/generated/prisma/enums";
import { CareerApiError, changeApplicationStatus } from "../api/career-api";
import { useCareerMutation } from "../hooks/use-career-request";
import { careerStatusChangeSchema } from "../schemas/career-request-schema";
import type { CareerApplicationSummaryDto } from "../server/career-dto";
import { ApplicationStatus, applicationStatusOptions } from "./application-status";

export type CareerStatusResult = "updated" | "unchanged" | "conflict";

export const careerStatusMessages: Record<CareerStatusResult, string> = {
    updated: "Application status saved.",
    unchanged: "The application already has this status.",
    conflict: "The status change could not be saved. Review the latest application data before trying again.",
};

export function ApplicationStatusDialog({ application, onChanged, disabled = false }: {
    application: CareerApplicationSummaryDto;
    onChanged: (result: CareerStatusResult) => void;
    disabled?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const mutation = useCareerMutation();
    return (
        <Dialog open={open} onOpenChange={(next) => {
            if (!mutation.isPending()) {
                mutation.clearError();
                setOpen(next);
            }
        }}>
            <DialogTrigger asChild>
                <Button variant="outline" disabled={disabled || application.archivedAt !== null}
                    aria-label={`Edit status for ${application.role} at ${application.company}`}>Edit status</Button>
            </DialogTrigger>
            {open && <StatusDialogContent application={application} mutation={mutation} onChanged={(result) => {
                setOpen(false);
                onChanged(result);
            }} onClose={() => setOpen(false)} />}
        </Dialog>
    );
}

function StatusDialogContent({ application, mutation, onChanged, onClose }: {
    application: CareerApplicationSummaryDto;
    mutation: ReturnType<typeof useCareerMutation>;
    onChanged: (result: CareerStatusResult) => void;
    onClose: () => void;
}) {
    const id = useId();
    const [status, setStatus] = useState<CareerApplicationStatus>(application.status);
    const [confirmed, setConfirmed] = useState(false);
    const [validation, setValidation] = useState("");
    const reopening = status !== application.status &&
        ["ACCEPTED", "REJECTED", "WITHDRAWN", "NO_RESPONSE"].includes(application.status);

    function submit() {
        if (mutation.isPending()) return;
        if (reopening && !confirmed) {
            setValidation("Confirm the change from a closed status to continue.");
            return;
        }
        const input = careerStatusChangeSchema.safeParse({
            status, expectedStatusVersion: application.statusVersion, confirmReopen: reopening && confirmed,
        });
        if (!input.success) {
            setValidation("Choose a valid application status.");
            return;
        }
        setValidation("");
        void mutation.run(
            (signal) => changeApplicationStatus(application.id, input.data, signal),
            () => onChanged(status === application.status ? "unchanged" : "updated"),
            (error) => {
                if (error instanceof CareerApiError && error.status === 409) onChanged("conflict");
            },
        );
    }

    return (
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Edit application status</DialogTitle>
                <DialogDescription className="wrap-break-word">{application.role} at {application.company}</DialogDescription>
            </DialogHeader>
            <form className="mt-5 space-y-5" onSubmit={(event) => { event.preventDefault(); submit(); }} aria-busy={mutation.pending}>
                <div>
                    <p className="mb-2 text-sm text-text-secondary">Current status</p>
                    <ApplicationStatus status={application.status} />
                </div>
                <Select id={`${id}-status`} label="New status" value={status} options={applicationStatusOptions}
                    disabled={mutation.pending} triggerClassName="h-11 sm:h-10" onChange={(value) => {
                        if (value) setStatus(value);
                        setConfirmed(false);
                        setValidation("");
                        mutation.clearError();
                    }} />
                {reopening && (
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-border p-3 text-sm">
                        <input type="checkbox" checked={confirmed} disabled={mutation.pending} className="mt-1 size-5 shrink-0 accent-primary"
                            onChange={(event) => { setConfirmed(event.target.checked); setValidation(""); }} />
                        <span>I confirm changing this application from its closed status.</span>
                    </label>
                )}
                {validation && <p role="alert" className="text-sm text-danger">{validation}</p>}
                {mutation.error && <p role="alert" className="text-sm text-danger">{mutation.error}</p>}
                <DialogFooter>
                    <Button variant="secondary" disabled={mutation.pending} onClick={onClose}>Cancel</Button>
                    <Button type="submit" disabled={mutation.pending}>{mutation.pending ? "Saving…" : "Save status"}</Button>
                </DialogFooter>
            </form>
        </DialogContent>
    );
}
