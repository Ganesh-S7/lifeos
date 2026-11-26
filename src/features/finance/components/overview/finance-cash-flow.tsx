"use client";

import { useState } from "react";
import Link from "next/link";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartSkeleton, LoadError } from "@/components/ui";
import { useWidgetResource } from "@/features/dashboard/components/dashboard-history";
import { TrendRangeChips } from "@/features/dashboard/components/trend-range-chips";
import { defaultFinanceTrendRange, type FinanceTrendRange } from "@/features/dashboard/types/finance-trend";
import { formatCurrency } from "@/lib/utils/currency";
import { FinanceRefreshNotice } from "../finance-refresh-notice";
import { ExtraSpendingTooltipRow } from "../extra-spending-tooltip-row";

const shortMonth = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
const fullMonth = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);

export function FinanceCashFlow({ owner, revision = 0 }: { owner?: string; revision?: number }) {
    const [range, setRange] = useState<FinanceTrendRange>(defaultFinanceTrendRange);
    const { data, error, refreshing, retry } = useWidgetResource("financeTrend", owner, revision, true, range);
    // Keep missing months as explicit nulls so the savings line never bridges unavailable history.
    const points = [];
    if (data?.length) {
        const byMonth = new Map(data.map(point => [point.month, point]));
        const date = monthDate(data[0].month);
        const end = data[data.length - 1].month;
        while (date.toISOString().slice(0, 7) <= end) {
            const month = date.toISOString().slice(0, 7);
            points.push(byMonth.get(month) ?? { month, source: null, income: null, expenses: null, savings: null });
            date.setUTCMonth(date.getUTCMonth() + 1);
        }
    }
    return <section className="min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">Cash flow</h2>
            <Link href="/finance/monthly-breakdown" className="text-xs text-primary hover:underline">Monthly Breakdown</Link>
        </div>
        <p className="mt-1 text-xs text-text-secondary">Monthly income, ordinary expenses and savings</p>
        <div className="mt-5 h-64 w-full min-w-0 lg:h-72">
            {!data ? error ? <LoadError message="Unable to load cash flow." onRetry={retry} /> : <ChartSkeleton /> : !data.length ? <p className="flex h-full items-center justify-center text-sm text-text-muted">No income or expenses recorded in this period.</p> : <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <ComposedChart data={points} accessibilityLayer aria-label="Cash flow in Indian rupees" margin={{left:0,right:8}}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                    <XAxis dataKey="month" tickFormatter={month => shortMonth.format(monthDate(month))} tick={{fill:"var(--text-secondary)",fontSize:11}} minTickGap={16} axisLine={false} tickLine={false} />
                    <YAxis width={64} tick={{fill:"var(--text-secondary)",fontSize:11}} tickFormatter={value=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",notation:"compact"}).format(Number(value))} axisLine={false} tickLine={false} />
                    <Tooltip filterNull={false} content={({active,payload,label})=>active && payload?.length ? <div className="rounded-xl border border-border p-3 text-xs text-text-primary" style={{backgroundColor:"var(--surface-elevated)"}}>
                        <p className="text-text-secondary">{fullMonth.format(monthDate(String(label)))}</p>
                        <p className="mt-1 text-text-secondary">{payload[0].payload.source === "historical" ? "Historical snapshot" : payload[0].payload.source === "live" ? "Recorded transactions" : "Unavailable history"}</p>
                        {payload.map(item=><p key={String(item.dataKey)} className="mt-1" style={{color:item.color ?? "var(--text-secondary)"}}>{item.name}: {item.value == null ? "Unavailable" : formatCurrency(Number(item.value),2)}</p>)}
                        <ExtraSpendingTooltipRow point={payload[0].payload} />
                    </div>:null} />
                    <Legend wrapperStyle={{fontSize:12}} />
                    <Bar dataKey="income" name="Income" fill="var(--chart-income)" radius={[4,4,0,0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="var(--chart-expenses)" radius={[4,4,0,0]} />
                    <Line dataKey="savings" name="Savings" stroke="var(--chart-savings)" strokeWidth={2} dot={{r:3}} connectNulls={false} />
                </ComposedChart>
            </ResponsiveContainer>}
        </div>
        <FinanceRefreshNotice message={error && data ? "Unable to refresh cash flow. Saved results retained." : ""} refreshing={refreshing} onRetry={retry} />
        <div className="mt-4"><TrendRangeChips label="Cash flow range" value={range} onChange={setRange} /></div>
        <p className="mt-3 text-xs text-text-muted">Historical snapshots + live transactions · Transfers and investments excluded · Gaps indicate unavailable history.</p>
    </section>;
}
