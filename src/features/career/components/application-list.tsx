import Link from "next/link";
import { Card } from "@/components/ui/card";
import { formatDateDisplay } from "@/lib/utils/date";
import { careerApplicationPath } from "../api/career-api";
import type { CareerApplicationSummaryDto } from "../server/career-dto";
import { ApplicationArchive } from "./application-archive";
import { ApplicationStatus } from "./application-status";

export function ApplicationList({ applications, onChanged, archived, filtered }: {
    applications: CareerApplicationSummaryDto[];
    onChanged: () => void;
    archived: boolean;
    filtered: boolean;
}) {
    if (applications.length === 0) {
        return (
            <Card className="px-5 py-10 text-center">
                <p className="font-semibold">{filtered ? "No matching applications" : archived ? "No archived applications" : "No applications yet"}</p>
                <p className="mt-2 text-sm text-text-secondary">
                    {filtered ? "Try changing your filters or going back a page." : archived ? "Applications you archive will appear here." : "Add an application to start tracking your job search."}
                </p>
            </Card>
        );
    }

    function title(application: CareerApplicationSummaryDto) {
        return (
            <div className="min-w-0 wrap-break-word">
                <Link href={careerApplicationPath(application.id)} className="font-semibold text-primary underline-offset-4 hover:underline focus-visible:underline">
                    {application.role}
                </Link>
                <p className="mt-1 text-sm text-text-secondary">{application.company}</p>
            </div>
        );
    }

    return (
        <>
            <Card className="hidden overflow-hidden p-0 lg:block">
                <table className="w-full table-fixed text-left text-sm">
                    <caption className="sr-only">Career applications</caption>
                    <thead className="border-b border-border bg-surface-subtle text-text-secondary">
                        <tr>
                            <th scope="col" className="w-[30%] px-4 py-3">Company and role</th>
                            <th scope="col" className="px-3 py-3">Location</th>
                            <th scope="col" className="px-3 py-3">Applied date</th>
                            <th scope="col" className="px-3 py-3">Status</th>
                            <th scope="col" className="px-3 py-3">Work mode</th>
                            <th scope="col" className="px-3 py-3">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                        {applications.map((application) => (
                            <tr key={application.id} className="align-top">
                                <td className="px-4 py-3">{title(application)}</td>
                                <td className="wrap-break-word px-3 py-3">{application.location ?? "—"}</td>
                                <td className="px-3 py-3">{application.appliedOn ? formatDateDisplay(application.appliedOn) : "—"}</td>
                                <td className="px-3 py-3"><ApplicationStatus status={application.status} /></td>
                                <td className="wrap-break-word px-3 py-3">{application.workMode ?? "—"}</td>
                                <td className="px-3 py-3"><ApplicationArchive application={application} onChanged={onChanged} compact /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Card>
            <ul className="space-y-3 lg:hidden" aria-label="Career applications">
                {applications.map((application) => (
                    <li key={application.id}>
                        <Card className="space-y-3 p-4">
                            {title(application)}
                            <div className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
                                <ApplicationStatus status={application.status} />
                                <span>{application.appliedOn ? `Applied ${formatDateDisplay(application.appliedOn)}` : "No applied date"}</span>
                            </div>
                            {(application.location || application.workMode) &&
                                <p className="wrap-break-word text-sm text-text-secondary">{[application.location, application.workMode].filter(Boolean).join(" · ")}</p>}
                            <ApplicationArchive application={application} onChanged={onChanged} compact />
                        </Card>
                    </li>
                ))}
            </ul>
        </>
    );
}
