"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Card } from "@/components/ui";
import type { CareerApplicationDetailDto } from "../server/career-dto";
import { InterviewCard } from "./interview-card";
import { InterviewForm, type InterviewChange } from "./interview-form";
import { careerInterviewsPath } from "../api/interview-api";

export const interviewChangeMessages: Record<InterviewChange, string> = {
    saved: "Interview saved.",
    removed: "The erroneous planned round was removed.",
    conflict: "The interview could not be saved because the record changed. Review the refreshed details before trying again.",
};

export function ApplicationInterviews({ application, refreshing, onChanged }: {
    application: CareerApplicationDetailDto;
    refreshing: boolean;
    onChanged: (change: InterviewChange) => void;
}) {
    const revealed = useRef(false);
    useEffect(() => {
        if (!revealed.current && window.location.hash.startsWith("#interview-")) {
            let targetId: string;
            try { targetId = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
            const target = document.getElementById(targetId);
            if (target) { target.scrollIntoView({ block: "start" }); revealed.current = true; }
        }
    }, [application.interviews]);
    return <section aria-labelledby="application-interviews-title" className="min-w-0 space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="application-interviews-title" className="text-lg font-semibold">Interview rounds</h2>
            <InterviewForm applicationId={application.id} roundNumber={Math.max(0, ...application.interviews.map(({ roundNumber }) => roundNumber)) + 1}
                disabled={refreshing || application.archivedAt !== null} onChanged={onChanged} />
        </header>
        <Link href={`${careerInterviewsPath}?view=all&applicationId=${encodeURIComponent(application.id)}`}
            className="inline-flex min-h-11 items-center text-sm text-primary underline">View this application’s interviews in the overview</Link>
        {application.interviews.length ? <ol className="space-y-4">
            {application.interviews.map((interview) => <li key={interview.id}>
                <InterviewCard interview={interview} application={application} disabled={refreshing} onChanged={onChanged} />
            </li>)}
        </ol> : <Card className="p-5 text-sm text-text-secondary">No interview rounds yet. Add a round when you are ready to prepare or schedule.</Card>}
    </section>;
}
