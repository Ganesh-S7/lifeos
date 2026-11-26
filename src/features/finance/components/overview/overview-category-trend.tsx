"use client";

import { ChartSkeleton, LoadError } from "@/components/ui";
import { useFinance } from "../../store/finance-store";
import { MonthlyCategoryTrend } from "../../monthly/components/monthly-charts";
import { useMonthlyBreakdown } from "../../monthly/hooks/use-monthly-breakdown";

export function OverviewCategoryTrend() {
    const { userId } = useFinance();
    return <CategoryTrendContent key={userId ?? "signed-out"} />;
}

function CategoryTrendContent() {
    const { finance, currentMonth, data, failed, retry, rows } = useMonthlyBreakdown();
    if (finance.ready && data && currentMonth && !failed) return <MonthlyCategoryTrend data={data} rows={rows} />;
    return <section className="min-w-0 h-full rounded-xl border border-border bg-surface p-4 sm:p-5" aria-label="Monthly category trend">
        <h2 className="text-sm font-semibold text-text-primary">Monthly category trend</h2>
        <div className="mt-4">
            {finance.loadError || failed ? <LoadError message="Unable to load monthly category history. Please try again." onRetry={failed ? retry : finance.retry} /> : <ChartSkeleton />}
        </div>
    </section>;
}
