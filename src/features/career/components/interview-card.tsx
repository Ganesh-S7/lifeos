"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui";
import { CareerApiError, careerApplicationPath } from "../api/career-api";
import { cancelInterview, removeErroneousInterview } from "../api/interview-api";
import { useCareerMutation } from "../hooks/use-career-request";
import type { CareerInterviewDto } from "../server/career-dto";
import { formatInterviewTime, interviewOffsetLabel } from "../utils/interview-time";
import { InterviewForm, interviewStatusOptions, interviewTypeOptions, type InterviewChange } from "./interview-form";

function InterviewAction({ interview, remove = false, onChanged }: {
    interview: CareerInterviewDto;
    remove?: boolean;
    onChanged: (change: InterviewChange) => void;
}) {
    const [open, setOpen] = useState(false);
    const [confirmed, setConfirmed] = useState(false);
    const mutation = useCareerMutation();
    const action = remove ? "Remove erroneous round" : "Cancel round";
    return <Dialog open={open} onOpenChange={(next) => {
        if (!mutation.isPending()) { mutation.clearError(); setConfirmed(false); setOpen(next); }
    }}>
        <DialogTrigger asChild><Button variant="outline">{action}</Button></DialogTrigger>
        <DialogContent>
            <DialogHeader>
                <DialogTitle>{action}?</DialogTitle>
                <DialogDescription>{remove ? "Permanently remove this planned round only if it was entered in error." :
                    "The cancelled round and its preparation notes, questions and feedback will remain available."}</DialogDescription>
            </DialogHeader>
            {remove && <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-border p-3 text-sm">
                <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={mutation.pending} className="mt-1 size-5 shrink-0" />
                <span>This planned round was entered in error. I confirm permanent removal.</span>
            </label>}
            {mutation.error && <p role="alert" className="mt-4 text-sm text-danger">{mutation.error}</p>}
            <DialogFooter>
                <Button variant="secondary" disabled={mutation.pending} onClick={() => setOpen(false)}>Keep round</Button>
                <Button variant={remove ? "danger" : "primary"} disabled={mutation.pending || (remove && !confirmed)} onClick={() => {
                    void mutation.run<unknown>((signal) => remove ? removeErroneousInterview(interview.applicationId, interview, signal) : cancelInterview(interview, signal),
                        () => { setOpen(false); onChanged(remove ? "removed" : "saved"); },
                        (error) => {
                            if (error instanceof CareerApiError && error.status === 409) { setOpen(false); onChanged("conflict"); }
                        });
                }}>{mutation.pending ? "Saving…" : action}</Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>;
}

export function InterviewCard({ interview, application, disabled = false, onChanged }: {
    interview: CareerInterviewDto;
    application?: { company: string; role: string; archivedAt: string | null };
    disabled?: boolean;
    onChanged: (change: InterviewChange) => void;
}) {
    const readonly = disabled || Boolean(application?.archivedAt);
    return <Card id={`interview-${interview.id}`} className="min-w-0 scroll-mt-24 space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="min-w-0 wrap-break-word font-semibold">Round {interview.roundNumber} · {interview.title}</h3>
            <Badge variant={interview.status === "COMPLETED" ? "success" : interview.status === "CANCELLED" ? "neutral" : "info"}>
                {interviewStatusOptions.find(({ value }) => value === interview.status)?.label}
            </Badge>
        </div>
        {application && <p className="wrap-break-word text-sm">
            <Link href={`${careerApplicationPath(interview.applicationId)}#interview-${encodeURIComponent(interview.id)}`}
                className="text-primary underline underline-offset-4">{application.company} · {application.role}</Link>
            {application.archivedAt && <span className="ml-2 text-text-secondary">(Archived application)</span>}
        </p>}
        <p className="text-sm text-text-secondary">
            {interviewTypeOptions.find(({ value }) => value === interview.interviewType)?.label}
            {interview.interviewerName && ` · ${interview.interviewerName}`}
        </p>
        {interview.scheduledAt ?
            <p className="wrap-break-word text-sm font-medium">
                <time dateTime={interview.scheduledAt}>{formatInterviewTime(interview.scheduledAt, interview.timeZone ?? "UTC")}</time>
                <span className="block text-xs font-normal text-text-secondary">
                    {interview.timeZone ? `${interview.timeZone} · ${interviewOffsetLabel(interview.scheduledAt, interview.timeZone)}` : "UTC (timezone not recorded)"}
                </span>
            </p> : <p className="text-sm text-text-secondary">{interview.status === "PLANNED" ? "Time to be arranged" : "No scheduled time recorded"}</p>}
        {interview.meetingUrl && <a className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm text-primary underline"
            href={interview.meetingUrl} target="_blank" rel="noreferrer">Open meeting link</a>}
        <details className="rounded-md border border-border px-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Preparation, questions and feedback</summary>
            <dl className="space-y-3 pb-3 text-sm">
                {[
                    ["Preparation notes", interview.preparationNotes],
                    ["Questions asked", interview.questionsAsked],
                    ["Feedback", interview.feedback],
                ].map(([label, value]) => <div key={label}>
                    <dt className="font-medium text-text-secondary">{label}</dt>
                    <dd className="mt-1 wrap-break-word whitespace-pre-wrap">{value || "Not recorded"}</dd>
                </div>)}
            </dl>
        </details>
        <div className="flex flex-wrap gap-2">
            <InterviewForm applicationId={interview.applicationId} interview={interview} disabled={readonly} onChanged={onChanged} />
            {!readonly && (interview.status === "PLANNED" || interview.status === "SCHEDULED") &&
                <InterviewAction interview={interview} onChanged={onChanged} />}
            {!readonly && interview.status === "PLANNED" &&
                <InterviewAction interview={interview} remove onChanged={onChanged} />}
        </div>
    </Card>;
}
