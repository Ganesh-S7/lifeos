"use client";

import { useId, useState, type FormEvent } from "react";
import { z } from "zod";
import {
    Button, DatePicker, Dialog, DialogContent, DialogDescription, DialogFooter,
    DialogHeader, DialogTitle, DialogTrigger, Input, Select,
} from "@/components/ui";
import { formatDateValue, parseDateValue } from "@/lib/utils/date";
import type { CareerApplicationStatus } from "@/generated/prisma/enums";
import { createApplication, updateApplication } from "../api/career-api";
import { useCareerMutation } from "../hooks/use-career-request";
import { careerApplicationCreateSchema, careerApplicationUpdateSchema } from "../schemas/career-request-schema";
import type { CareerApplicationDetailDto } from "../server/career-dto";
import { ApplicationStatus, applicationStatusOptions } from "./application-status";

const fields = [
    ["company", "Company", "text"],
    ["role", "Job title", "text"],
    ["location", "Location", "text"],
    ["jobDescription", "Job description", "textarea"],
    ["jobUrl", "Job URL", "url"],
    ["employmentType", "Employment type", "text"],
    ["workMode", "Work mode", "text"],
    ["applicationSource", "Application source", "text"],
    ["expectedSalaryMin", "Minimum salary", "decimal"],
    ["expectedSalaryMax", "Maximum salary", "decimal"],
    ["salaryCurrency", "Currency code", "text"],
    ["resumeLabel", "Resume label", "text"],
    ["recruiterName", "Recruiter name", "text"],
    ["recruiterEmail", "Recruiter email", "email"],
    ["recruiterPhone", "Recruiter phone", "tel"],
    ["notes", "Notes", "textarea"],
    ["followUpNote", "Follow-up note", "textarea"],
] as const;

type Field = typeof fields[number][0];

function DateField({ id, label, value, onChange, error, disabled }: {
    id: string;
    label: string;
    value: Date | null;
    onChange: (value: Date | null) => void;
    error?: string;
    disabled: boolean;
}) {
    return (
        <div className="min-w-0">
            <DatePicker id={id} label={label} value={value} onChange={onChange}
                error={error} disabled={disabled} triggerClassName="h-11 sm:h-10" />
            {value && <Button size="sm" variant="ghost" onClick={() => onChange(null)} disabled={disabled}>Clear {label.toLowerCase()}</Button>}
        </div>
    );
}

export function ApplicationForm({ application, onSaved }: {
    application?: CareerApplicationDetailDto;
    onSaved: (saved: CareerApplicationDetailDto) => void;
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
                <Button variant={application ? "secondary" : "primary"}>{application ? "Edit application" : "Add application"}</Button>
            </DialogTrigger>
            {open && <ApplicationFormContent application={application} mutation={mutation}
                onClose={() => setOpen(false)} onSaved={onSaved} />}
        </Dialog>
    );
}

function ApplicationFormContent({ application, mutation, onClose, onSaved }: {
    application?: CareerApplicationDetailDto;
    mutation: ReturnType<typeof useCareerMutation>;
    onClose: () => void;
    onSaved: (saved: CareerApplicationDetailDto) => void;
}) {
    const id = useId();
    const [status, setStatus] = useState<CareerApplicationStatus>("INTERESTED");
    const [appliedOn, setAppliedOn] = useState(() => application?.appliedOn ? parseDateValue(application.appliedOn) : null);
    const [followUpOn, setFollowUpOn] = useState(() => application?.nextFollowUpOn ? parseDateValue(application.nextFollowUpOn) : null);
    const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (mutation.isPending()) return;
        mutation.clearError();
        const form = new FormData(event.currentTarget);
        const metadata = {
            ...Object.fromEntries(fields.map(([key]) => {
                const value = String(form.get(key) ?? "").trim();
                return [key, value || (key === "company" || key === "role" ? "" : null)];
            })),
            appliedOn: appliedOn ? formatDateValue(appliedOn) : null,
            nextFollowUpOn: followUpOn ? formatDateValue(followUpOn) : null,
        };
        const saved = ({ application }: { application: CareerApplicationDetailDto }) => {
            onClose();
            onSaved(application);
        };
        if (application) {
            const input = careerApplicationUpdateSchema.safeParse({ ...metadata, expectedUpdatedAt: application.updatedAt });
            setErrors(input.success ? {} : z.flattenError(input.error).fieldErrors);
            if (input.success) void mutation.run((signal) => updateApplication(application.id, input.data, signal), saved);
        } else {
            const input = careerApplicationCreateSchema.safeParse({ ...metadata, status });
            setErrors(input.success ? {} : z.flattenError(input.error).fieldErrors);
            if (input.success) void mutation.run((signal) => createApplication(input.data, signal), saved);
        }
    }

    function field(name: Field) {
        const [, label, kind] = fields.find(([key]) => key === name)!;
        const fieldId = `${id}-${name}`;
        const error = errors[name]?.[0];
        const value = application?.[name] ?? "";
        if (kind === "textarea") {
            return (
                <div className="min-w-0 sm:col-span-2">
                    <label htmlFor={fieldId} className="mb-1.5 block text-sm font-medium">{label}</label>
                    <textarea id={fieldId} name={name} defaultValue={value} rows={3} maxLength={10_000}
                        aria-invalid={Boolean(error)} aria-describedby={error ? `${fieldId}-error` : undefined}
                        className="w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-text-primary focus-visible:outline-2 focus-visible:outline-primary sm:text-sm" />
                    {error && <p id={`${fieldId}-error`} className="text-xs text-danger">{error}</p>}
                </div>
            );
        }
        return <Input id={fieldId} name={name} label={label} defaultValue={value} error={error}
            type={kind === "decimal" ? "text" : kind} inputMode={kind === "decimal" ? "decimal" : undefined}
            required={name === "company" || name === "role"} placeholder={name === "salaryCurrency" ? "e.g. INR" : undefined} />;
    }

    const grid = "mt-3 grid min-w-0 gap-4 sm:grid-cols-2";
    const legend = "font-semibold text-text-primary";
    return (
        <DialogContent className="max-w-2xl">
            <DialogHeader>
                <DialogTitle>{application ? "Edit application" : "Add application"}</DialogTitle>
                <DialogDescription>Company and job title are required. Fill in the details you want to track.</DialogDescription>
            </DialogHeader>
            <form className="mt-5 space-y-5" onSubmit={submit} noValidate aria-busy={mutation.pending}>
                <fieldset disabled={mutation.pending} className="min-w-0 space-y-5">
                    <fieldset className="min-w-0">
                        <legend className={legend}>Job details</legend>
                        <div className={grid}>
                            {field("company")}{field("role")}{field("location")}{field("jobUrl")}
                            {field("employmentType")}{field("workMode")}{field("jobDescription")}
                        </div>
                    </fieldset>
                    <fieldset className="min-w-0 border-t border-border pt-2">
                        <legend className={legend}>Application</legend>
                        <div className={grid}>
                            {application ? <div><p className="mb-2 text-sm">Status</p><ApplicationStatus status={application.status} /></div> :
                                <Select id={`${id}-status`} label="Status" options={applicationStatusOptions} value={status}
                                    onChange={(value) => { if (value) setStatus(value); }} disabled={mutation.pending}
                                    triggerClassName="h-11 sm:h-10" />}
                            <DateField id={`${id}-applied`} label="Applied date" value={appliedOn} onChange={setAppliedOn}
                                error={errors.appliedOn?.[0]} disabled={mutation.pending} />
                            {field("applicationSource")}
                        </div>
                    </fieldset>
                    <fieldset className="min-w-0 border-t border-border pt-2">
                        <legend className={legend}>Compensation</legend>
                        <div className={grid}>{field("expectedSalaryMin")}{field("expectedSalaryMax")}{field("salaryCurrency")}</div>
                    </fieldset>
                    <fieldset className="min-w-0 border-t border-border pt-2">
                        <legend className={legend}>Additional details</legend>
                        <div className={grid}>
                            {field("resumeLabel")}{field("recruiterName")}{field("recruiterEmail")}{field("recruiterPhone")}{field("notes")}
                            <DateField id={`${id}-follow-up`} label="Next follow-up date" value={followUpOn} onChange={setFollowUpOn}
                                error={errors.nextFollowUpOn?.[0]} disabled={mutation.pending} />
                            {field("followUpNote")}
                        </div>
                    </fieldset>
                </fieldset>
                {Object.keys(errors).length > 0 && <p role="alert" className="text-sm text-danger">Check the highlighted fields and try again.</p>}
                {mutation.error && <p role="alert" className="text-sm text-danger">{mutation.error}</p>}
                <DialogFooter>
                    <Button variant="secondary" onClick={onClose} disabled={mutation.pending}>Cancel</Button>
                    <Button type="submit" disabled={mutation.pending}>{mutation.pending ? "Saving…" : "Save application"}</Button>
                </DialogFooter>
            </form>
        </DialogContent>
    );
}
