"use client";

import { useId, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, Input, Select } from "@/components/ui";
import type { CareerInterviewStatus, CareerInterviewType } from "@/generated/prisma/enums";
import { CareerApiError } from "../api/career-api";
import { saveInterview } from "../api/interview-api";
import { useCareerMutation } from "../hooks/use-career-request";
import { careerInterviewRequestSchema, careerInterviewStatusSchema, careerInterviewTypeSchema } from "../schemas/career-request-schema";
import { careerInterviewUpdateSchema } from "../schemas/interview-schema";
import type { CareerInterviewDto } from "../server/career-dto";
import { formatInterviewTime, interviewLocalTime, interviewOffsetLabel, isValidIanaTimeZone, possibleInterviewInstants } from "../utils/interview-time";

export type InterviewChange = "saved" | "conflict" | "removed";

export const interviewStatusOptions = careerInterviewStatusSchema.options.map((value) => ({
    value, label: value.charAt(0) + value.slice(1).toLowerCase(),
}));
export const interviewTypeOptions = careerInterviewTypeSchema.options.map((value) => ({
    value, label: value === "HR" ? "HR" : value.charAt(0) + value.slice(1).toLowerCase(),
}));

export function InterviewForm({ applicationId, interview, roundNumber = 1, disabled = false, onChanged }: {
    applicationId: string;
    interview?: CareerInterviewDto;
    roundNumber?: number;
    disabled?: boolean;
    onChanged: (change: InterviewChange) => void;
}) {
    const [open, setOpen] = useState(false);
    const mutation = useCareerMutation();
    return <Dialog open={open} onOpenChange={(next) => {
        if (!mutation.isPending()) { mutation.clearError(); setOpen(next); }
    }}>
        <DialogTrigger asChild><Button variant={interview ? "outline" : "primary"} disabled={disabled}>
            {interview ? "Edit round" : "Add interview round"}
        </Button></DialogTrigger>
        {open && <InterviewFormContent applicationId={applicationId} interview={interview} roundNumber={roundNumber}
            mutation={mutation} onClose={() => setOpen(false)} onChanged={(change) => { setOpen(false); onChanged(change); }} />}
    </Dialog>;
}

function InterviewFormContent({ applicationId, interview, roundNumber, mutation, onClose, onChanged }: {
    applicationId: string;
    interview?: CareerInterviewDto;
    roundNumber: number;
    mutation: ReturnType<typeof useCareerMutation>;
    onClose: () => void;
    onChanged: (change: InterviewChange) => void;
}) {
    const id = useId();
    const [status, setStatus] = useState<CareerInterviewStatus>(interview?.status ?? "PLANNED");
    const [type, setType] = useState<CareerInterviewType>(interview?.interviewType ?? "TECHNICAL");
    const [zone, setZone] = useState(() => interview?.timeZone ?? (interview?.scheduledAt ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone));
    const [local, setLocal] = useState(() => interview?.scheduledAt ? interviewLocalTime(interview.scheduledAt, interview.timeZone ?? "UTC") : "");
    const [choice, setChoice] = useState(interview?.scheduledAt ?? "");
    const [expectedUpdatedAt] = useState(interview?.updatedAt);
    const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
    const candidates = local && isValidIanaTimeZone(zone) ? possibleInterviewInstants(local, zone) : [];
    const selected = candidates.length === 1 ? candidates[0] : candidates.find((value) => value === choice);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (mutation.isPending()) return;
        if (local && (!selected || !isValidIanaTimeZone(zone))) {
            setErrors({ scheduledAt: [candidates.length > 1 ? "Choose which occurrence of this repeated local time to use." :
                "This local time does not exist in that timezone, or the timezone is invalid. Choose a valid date and time."] });
            return;
        }
        const form = new FormData(event.currentTarget);
        const value = {
            roundNumber: Number(form.get("roundNumber")), title: String(form.get("title") ?? ""),
            interviewType: type, status, scheduledAt: local ? selected : null, timeZone: local ? zone : null,
            ...Object.fromEntries(["interviewerName", "meetingUrl", "preparationNotes", "questionsAsked", "feedback"].map((key) =>
                [key, String(form.get(key) ?? "").trim() || null])),
        };
        const parsed = interview
            ? careerInterviewUpdateSchema.safeParse({ ...value, expectedUpdatedAt })
            : careerInterviewRequestSchema.safeParse(value);
        if (!parsed.success) { setErrors(z.flattenError(parsed.error).fieldErrors); return; }
        setErrors({});
        void mutation.run((signal) => saveInterview(applicationId, parsed.data, signal, interview?.id),
            () => onChanged("saved"), (error) => {
                if (error instanceof CareerApiError && error.status === 409 && error.code !== "DUPLICATE_ROUND") onChanged("conflict");
            });
    }

    return <DialogContent className="max-w-2xl">
        <DialogHeader>
            <DialogTitle>{interview ? "Edit interview round" : "Add interview round"}</DialogTitle>
            <DialogDescription>Schedule in the selected timezone and keep your preparation and feedback together.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="mt-5 space-y-5" aria-busy={mutation.pending}>
            <fieldset disabled={mutation.pending} className="grid min-w-0 gap-4 sm:grid-cols-2">
                <Input name="roundNumber" label="Round number" type="number" min={1} step={1} required
                    defaultValue={interview?.roundNumber ?? roundNumber} error={errors.roundNumber?.[0]} />
                <Input name="title" label="Round title" required defaultValue={interview?.title ?? ""} error={errors.title?.[0]} />
                <Select id={`${id}-type`} label="Interview type" value={type} options={interviewTypeOptions}
                    onChange={(value) => { if (value) setType(value); }} disabled={mutation.pending} triggerClassName="h-11 sm:h-10" />
                <Select id={`${id}-status`} label="Interview status" value={status}
                    options={interviewStatusOptions.map((option) => ({ ...option, disabled: interview?.status === "COMPLETED" && option.value !== "COMPLETED" }))}
                    onChange={(value) => { if (value) setStatus(value); }} disabled={mutation.pending} triggerClassName="h-11 sm:h-10" />
                <div className="min-w-0 sm:col-span-2">
                    <Input label="IANA timezone" value={zone} placeholder="e.g. Asia/Kolkata"
                        onChange={(event) => { setZone(event.target.value); setChoice(""); }} error={errors.timeZone?.[0]} />
                    <p className="mt-1 text-xs text-text-secondary">Changing this timezone keeps the clock time below and reschedules the instant.</p>
                </div>
                <div className="min-w-0 sm:col-span-2">
                    <Input label="Date and time in selected timezone" type="datetime-local" step="0.001" min="1000-01-01T00:00"
                        value={local} onChange={(event) => { setLocal(event.target.value); setChoice(""); }}
                        error={errors.scheduledAt?.[0]} className="min-w-0" />
                    {local && <Button variant="ghost" size="sm" onClick={() => { setLocal(""); setChoice(""); }}>Clear scheduled time</Button>}
                </div>
                {candidates.length > 1 && <div className="sm:col-span-2">
                    <Select id={`${id}-occurrence`} label="This clock time occurs twice. Choose an occurrence." value={choice || null}
                        options={candidates.map((value, index) => ({
                            value, label: `${index === 0 ? "Earlier" : "Later"} · ${interviewOffsetLabel(value, zone)}`,
                        }))} onChange={(value) => setChoice(value ?? "")} triggerClassName="h-11 sm:h-10" disabled={mutation.pending} />
                </div>}
                {selected && <p className="text-xs text-text-secondary sm:col-span-2">Scheduled for {formatInterviewTime(selected, zone)} ({zone}).</p>}
                <Input name="interviewerName" label="Interviewer name" defaultValue={interview?.interviewerName ?? ""} error={errors.interviewerName?.[0]} />
                <Input name="meetingUrl" label="Meeting URL" type="url" defaultValue={interview?.meetingUrl ?? ""} error={errors.meetingUrl?.[0]} />
                {(["preparationNotes", "questionsAsked", "feedback"] as const).map((name) => (
                    <div key={name} className="min-w-0 sm:col-span-2">
                        <label htmlFor={`${id}-${name}`} className="mb-1.5 block text-sm font-medium">
                            {{ preparationNotes: "Preparation notes", questionsAsked: "Questions asked", feedback: "Feedback" }[name]}
                        </label>
                        <textarea id={`${id}-${name}`} name={name} rows={3} maxLength={10_000} defaultValue={interview?.[name] ?? ""}
                            aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `${id}-${name}-error` : undefined}
                            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-text-primary focus-visible:outline-2 focus-visible:outline-primary sm:text-sm" />
                        {errors[name] && <p id={`${id}-${name}-error`} className="text-xs text-danger">{errors[name]?.[0]}</p>}
                    </div>
                ))}
            </fieldset>
            {Object.keys(errors).length > 0 && <p role="alert" className="text-sm text-danger">Check the highlighted fields before saving.</p>}
            {mutation.error && <p role="alert" className="text-sm text-danger">{mutation.error}</p>}
            <DialogFooter>
                <Button variant="secondary" disabled={mutation.pending} onClick={onClose}>Cancel</Button>
                <Button type="submit" disabled={mutation.pending}>{mutation.pending ? "Saving…" : "Save interview"}</Button>
            </DialogFooter>
        </form>
    </DialogContent>;
}
