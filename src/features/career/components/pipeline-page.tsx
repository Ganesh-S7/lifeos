"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, LoadError, Skeleton } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import { careerApplicationPath, careerApplicationsPath, careerPipelineApi, loadCareerPipeline } from "../api/career-api";
import { useCareerResource } from "../hooks/use-career-request";
import type { CareerApplicationSummaryDto } from "../server/career-dto";
import { ApplicationStatus, applicationStatusOptions } from "./application-status";
import { ApplicationStatusDialog, careerStatusMessages, type CareerStatusResult } from "./application-status-dialog";

export function PipelineGroups({ applications, onChanged, refreshing = false }: {
    applications: CareerApplicationSummaryDto[];
    onChanged: (result: CareerStatusResult) => void;
    refreshing?: boolean;
}) {
    const groups = new Map(applicationStatusOptions.map(({ value }) => [value, [] as CareerApplicationSummaryDto[]]));
    for (const application of applications) groups.get(application.status)!.push(application);
    return (
        <div className="grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-4">
            {applicationStatusOptions.map(({ value, label }) => {
                const applications = groups.get(value) ?? [];
                return (
                    <section key={value} aria-label={label} className="min-w-0 space-y-3">
                        <h2 className="flex items-center justify-between gap-2 text-sm font-semibold">
                            {label}<span className="text-text-secondary">{applications.length}</span>
                        </h2>
                        {applications.length ? (
                            <ul className="space-y-3">
                                {applications.map((application) => (
                                    <li key={application.id}>
                                        <Card className="min-w-0 space-y-3 p-4">
                                            <div className="wrap-break-word">
                                                <Link className="font-semibold text-primary underline-offset-4 hover:underline focus-visible:underline"
                                                    href={careerApplicationPath(application.id)}>{application.role}</Link>
                                                <p className="mt-1 text-sm text-text-secondary">{application.company}</p>
                                            </div>
                                            {application.location && <p className="wrap-break-word text-sm text-text-secondary">{application.location}</p>}
                                            <p className="text-xs text-text-secondary">
                                                {application.appliedOn ? `Applied ${formatDateDisplay(application.appliedOn)}` : "No applied date"}
                                            </p>
                                            <ApplicationStatus status={application.status} />
                                            <div><ApplicationStatusDialog application={application} onChanged={onChanged} disabled={refreshing} /></div>
                                        </Card>
                                    </li>
                                ))}
                            </ul>
                        ) : <p className="rounded-xl border border-dashed border-border p-4 text-sm text-text-secondary">No applications in this stage.</p>}
                    </section>
                );
            })}
        </div>
    );
}

export function PipelinePage() {
    const resource = useCareerResource(careerPipelineApi, loadCareerPipeline);
    const [notice, setNotice] = useState<{ owner: string; message: string }>();
    function changed(result: CareerStatusResult) {
        if (resource.owner) setNotice({ owner: resource.owner, message: careerStatusMessages[result] });
        resource.reload();
    }
    return (
        <div className="space-y-5">
            <header>
                <h1 className="text-2xl font-semibold tracking-tight">Application pipeline</h1>
                <p className="mt-1 text-sm text-text-secondary">Your active applications, grouped by recruitment stage.</p>
            </header>
            {notice && notice.owner === resource.owner && <p role="status" className="rounded-xl border border-border bg-surface p-4 text-sm">{notice.message}</p>}
            {resource.refreshing && <p role="status" className="text-sm text-text-secondary">Refreshing pipeline…</p>}
            {resource.error ? <LoadError message={resource.error} onRetry={resource.reload} /> : resource.data ? (
                <>
                    {!resource.data.length && <Card className="space-y-2 p-5">
                        <h2 className="font-semibold">No active applications yet</h2>
                        <p className="text-sm text-text-secondary">Add an application or restore an archived application to see it here.</p>
                        <Link href={careerApplicationsPath} className="inline-flex min-h-11 items-center text-sm text-primary underline">Go to applications</Link>
                    </Card>}
                    <PipelineGroups key={resource.owner} applications={resource.data} onChanged={changed} refreshing={resource.refreshing} />
                </>
            ) : <div role="status" className="space-y-3"><span className="sr-only">Loading all applications…</span>
                <Skeleton className="h-32 rounded-xl" /><Skeleton className="h-32 rounded-xl" /></div>}
        </div>
    );
}
