"use client";

import { useState } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui";
import { archiveApplication } from "../api/career-api";
import { useCareerMutation } from "../hooks/use-career-request";
import type { CareerApplicationSummaryDto } from "../server/career-dto";

export function ApplicationArchive({ application, onChanged, compact = false }: {
    application: CareerApplicationSummaryDto;
    onChanged: () => void;
    compact?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const mutation = useCareerMutation();
    const restoring = application.archivedAt !== null;
    const action = restoring ? "Restore" : "Archive";
    return (
        <Dialog open={open} onOpenChange={(next) => {
            if (!mutation.isPending()) {
                mutation.clearError();
                setOpen(next);
            }
        }}>
            <DialogTrigger asChild>
                <Button variant="outline" size={compact ? "sm" : "md"} aria-label={`${action} ${application.role} at ${application.company}`}>
                    {action}
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{action} application?</DialogTitle>
                    <DialogDescription className="wrap-break-word">
                        {application.role} at {application.company} will move to your {restoring ? "active" : "archived"} applications.
                    </DialogDescription>
                </DialogHeader>
                {mutation.error && <p role="alert" className="mt-4 text-sm text-danger">{mutation.error}</p>}
                <DialogFooter>
                    <Button variant="secondary" disabled={mutation.pending} onClick={() => setOpen(false)}>Cancel</Button>
                    <Button disabled={mutation.pending} onClick={() => {
                        void mutation.run((signal) => archiveApplication(application.id, !restoring, signal), () => {
                            setOpen(false);
                            onChanged();
                        });
                    }}>{mutation.pending ? (restoring ? "Restoring…" : "Archiving…") : action}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
