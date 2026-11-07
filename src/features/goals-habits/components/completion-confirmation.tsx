"use client";

import type { ComponentProps } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";

export function CompletionConfirmation({ selection, pending, locked, error, onDismiss, onConfirm, onCloseAutoFocus }: {
    selection: { date: string; name: string; undo: boolean } | null;
    pending: boolean; locked: boolean; error: string;
    onDismiss: () => void; onConfirm: () => void;
    onCloseAutoFocus: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
}) {
    return <Dialog open={Boolean(selection)} onOpenChange={(open) => { if (!open) onDismiss(); }}>
        {selection && <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
            <DialogHeader>
                <DialogTitle>{selection.undo ? "Undo past completion?" : "Record past completion?"}</DialogTitle>
                <DialogDescription className="wrap-anywhere">{selection.name} · {formatDateDisplay(selection.date)}</DialogDescription>
            </DialogHeader>
            {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
            <DialogFooter>
                <Button variant="secondary" className="min-h-11" disabled={pending} onClick={onDismiss}>Cancel</Button>
                <Button className="min-h-11" disabled={locked} onClick={onConfirm}>
                    {pending ? "Saving…" : selection.undo ? "Confirm undo" : "Confirm completion"}
                </Button>
            </DialogFooter>
        </DialogContent>}
    </Dialog>;
}
