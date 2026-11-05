"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Badge, Card, LoadError, Skeleton } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { careerApplicationsApi, careerApplicationsPath, type CareerApplicationResponse } from "../api/career-api";
import { useCareerResource } from "../hooks/use-career-request";
import type { CareerApplicationDetailDto } from "../server/career-dto";
import { ApplicationArchive } from "./application-archive";
import { ApplicationForm } from "./application-form";
import { ApplicationStatus } from "./application-status";
import { ApplicationStatusDialog, careerStatusMessages } from "./application-status-dialog";
import { ApplicationInterviews, interviewChangeMessages } from "./application-interviews";
import { ApplicationFollowUp, followUpMessages } from "./application-follow-up";

const timestampFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });
const linkClass = "text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-primary";

function DetailSection({ title, fields }: { title: string; fields: [string, ReactNode][] }) {
    const present = fields.filter(([, value]) => value != null && value !== "");
    if (!present.length) return null;
    return (
        <Card className="min-w-0 p-4 sm:p-5">
            <h2 className="font-semibold">{title}</h2>
            <dl className="mt-4 space-y-4">
                {present.map(([label, value]) => (
                    <div key={label} className="min-w-0">
                        <dt className="text-xs font-medium text-text-secondary">{label}</dt>
                        <dd className="mt-1 wrap-break-word whitespace-pre-wrap text-sm">{value}</dd>
                    </div>
                ))}
            </dl>
        </Card>
    );
}

function salary(amount: string | null, currency: string | null) {
    return amount === null ? null : [currency, amount].filter(Boolean).join(" ");
}

function ApplicationDetails({ application }: { application: CareerApplicationDetailDto }) {
    return (
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            <div className="min-w-0 space-y-4">
                <DetailSection title="Job details" fields={[
                    ["Location", application.location], ["Employment type", application.employmentType],
                    ["Work mode", application.workMode],
                    ["Job URL", application.jobUrl && <a className={linkClass} href={application.jobUrl} target="_blank" rel="noreferrer">Open job posting</a>],
                    ["Job description", application.jobDescription],
                ]} />
                <DetailSection title="Application information" fields={[
                    ["Applied date", application.appliedOn && formatDateDisplay(application.appliedOn)],
                    ["Application source", application.applicationSource], ["Resume label", application.resumeLabel],
                ]} />
                <DetailSection title="Compensation" fields={[
                    ["Minimum salary", salary(application.expectedSalaryMin, application.salaryCurrency)],
                    ["Maximum salary", salary(application.expectedSalaryMax, application.salaryCurrency)],
                ]} />
                <DetailSection title="Recruiter" fields={[
                    ["Name", application.recruiterName], ["Email", application.recruiterEmail], ["Phone", application.recruiterPhone],
                ]} />
                <DetailSection title="Notes" fields={[["Application notes", application.notes]]} />
            </div>
            <Card className="min-w-0 self-start p-4 sm:p-5">
                <h2 className="font-semibold">Status history</h2>
                {application.statusHistory.length ? (
                    <ol className="mt-4 space-y-4 border-l border-border pl-4">
                        {application.statusHistory.map((entry) => (
                            <li key={entry.id} className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    {entry.fromStatus ? (
                                        <>
                                            <ApplicationStatus status={entry.fromStatus} />
                                            <span className="text-sm text-text-secondary">to</span>
                                        </>
                                    ) : <span className="text-sm text-text-secondary">Created as</span>}
                                    <ApplicationStatus status={entry.toStatus} />
                                </div>
                                <time className="block text-xs text-text-secondary" dateTime={entry.changedAt}>
                                    {timestampFormat.format(new Date(entry.changedAt))}
                                </time>
                            </li>
                        ))}
                    </ol>
                ) : <p className="mt-3 text-sm text-text-secondary">No history recorded.</p>}
            </Card>
        </div>
    );
}

export function ApplicationDetailPage({ id }: { id: string }) {
    const resource = useCareerResource<CareerApplicationResponse>(`${careerApplicationsApi}/${encodeURIComponent(id)}`);
    const application = resource.data?.application;
    const [notice, setNotice] = useState<{ owner: string; id: string; message: string }>();
    return (
        <div className="space-y-5">
            <Link href={careerApplicationsPath} className={`inline-flex min-h-11 items-center text-sm ${linkClass}`}>Back to applications</Link>
            {notice?.owner === resource.owner && notice?.id === id &&
                <p role="status" className="rounded-xl border border-border bg-surface p-4 text-sm">{notice.message}</p>}
            {resource.refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing application…</p>}
            {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : application ? (
                <div key={resource.owner} className="space-y-5">
                    <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div className="min-w-0 space-y-2">
                            <h1 className="wrap-break-word text-2xl font-semibold tracking-tight">{application.role}</h1>
                            <p className="wrap-break-word text-text-secondary">{application.company}</p>
                            <div className="flex flex-wrap items-center gap-2">
                                <ApplicationStatus status={application.status} />
                                {application.archivedAt && <Badge>Archived</Badge>}
                            </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2">
                            <ApplicationForm application={application} onSaved={(saved) => resource.replace({ application: saved })} />
                            <ApplicationStatusDialog application={application} disabled={resource.refreshing} onChanged={(result) => {
                                if (resource.owner) setNotice({ owner: resource.owner, id, message: careerStatusMessages[result] });
                                resource.reload();
                            }} />
                            <ApplicationArchive application={application} onChanged={resource.reload} />
                        </div>
                    </header>
                    <ApplicationDetails application={application} />
                    <section id="follow-up" className="min-w-0 scroll-mt-20">
                        <ApplicationFollowUp application={application} disabled={resource.refreshing} onChanged={(change) => {
                            if (resource.owner) setNotice({ owner: resource.owner, id, message: followUpMessages[change] });
                            resource.reload();
                        }} />
                    </section>
                    <ApplicationInterviews key={application.id} application={application} refreshing={resource.refreshing} onChanged={(result) => {
                        if (resource.owner) setNotice({ owner: resource.owner, id, message: interviewChangeMessages[result] });
                        resource.reload();
                    }} />
                </div>
            ) : (
                <div role="status" className="space-y-3">
                    <span className="sr-only">Loading application…</span>
                    <Skeleton className="h-16 rounded-xl" />
                    <Skeleton className="h-40 rounded-xl" />
                </div>
            )}
        </div>
    );
}
