"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, LoadError, Skeleton, SkeletonRegion } from "@/components/ui";
import { useFinance } from "../../store/finance-store";
import { useMonthlyBreakdown } from "../hooks/use-monthly-breakdown";
import { MonthlyTable } from "./monthly-table";
import { SpendingPlanDialog } from "./spending-plan-dialog";

export function MonthlyBreakdown() {
    const finance = useFinance();
    return <MonthlyBreakdownContent key={finance.userId ?? "signed-out"} />;
}

function MonthlyBreakdownContent() {
    const { finance, currentMonth, data, setData, failed, retry, rows } = useMonthlyBreakdown();
    const [editing, setEditing] = useState(false);

    return (
        <div className="min-w-0 space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-text-primary">Monthly Breakdown</h1>
                    <p className="mt-2 max-w-3xl text-sm text-text-secondary">Historical spending and live monthly records.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <Link href="/finance" className="text-sm text-primary hover:underline">Finance overview</Link>
                    <Button disabled={!data || !finance.ready} onClick={() => setEditing(true)}>Manage spending plan</Button>
                </div>
            </header>
            {!finance.ready ? (
                finance.loadError ? <LoadError message="Unable to load your finance records. Please try again." onRetry={finance.retry} /> : <MonthlyLoading />
            ) : failed ? <LoadError message="Unable to load your monthly breakdown. Please try again." onRetry={retry} /> : !data || !currentMonth ? <MonthlyLoading /> : (
                <>
                    {!data.snapshots.length && <p className="text-sm text-text-secondary">Historical monthly spending is not available yet. Missing history is shown as unavailable.</p>}
                    <MonthlyTable data={data} rows={rows} />
                    <p className="text-xs text-text-muted">Live totals include ordinary expenses, including Untracked expenses. Transfers and portfolio trades are excluded. The Invest column only counts expenses actually categorized as Invest. Fuel corresponds to the source spreadsheet&apos;s Fule label.</p>
                    {editing && <SpendingPlanDialog plan={data.plan} onClose={() => setEditing(false)} onSaved={(plan) => setData({ ...data, plan })} />}
                </>
            )}
        </div>
    );
}

function MonthlyLoading() {
    return (
        <SkeletonRegion label="Loading monthly breakdown" className="space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-64 w-full" />
        </SkeletonRegion>
    );
}
