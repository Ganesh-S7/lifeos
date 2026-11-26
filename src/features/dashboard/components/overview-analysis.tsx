"use client";

import { useId, useState, type ReactNode, type Ref } from "react";
import Link from "next/link";
import {
    Bar,
    ComposedChart,
    CartesianGrid,
    Cell,
    Legend,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    DefaultTooltipContent,
    XAxis,
    YAxis,
} from "recharts";
import { Card, ChartSkeleton, LoadError, SkeletonRegion } from "@/components/ui";
import { FinanceRefreshNotice } from "@/features/finance/components/finance-refresh-notice";
import { formatHealthNumber } from "@/features/health/utils/health-formatters";
import { formatCurrency } from "@/lib/utils/currency";
import { formatDateDisplay, parseDateValue } from "@/lib/utils/date";
import { defaultFinanceTrendRange, type FinanceTrendPoint, type FinanceTrendRange } from "../types/finance-trend";
import { useDashboardWidget } from "./dashboard-history";
import { TrendRangeChips } from "./trend-range-chips";
import { ExtraSpendingTooltipRow } from "@/features/finance/components/extra-spending-tooltip-row";

const axis = { fill: "var(--text-secondary)", fontSize: 11 };
const tooltipStyle = {
    backgroundColor: "var(--surface-elevated)",
    border: "1px solid var(--border)",
    borderRadius: 12,
    color: "var(--text-primary)",
    fontSize: 12,
    boxShadow: "none",
};
const tooltipLabelStyle = { color: "var(--text-secondary)", marginBottom: 4 };
const shortMonth = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
const fullMonth = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const compactINR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", notation: "compact", maximumFractionDigits: 1 });
const formatMonth = (month: string, formatter: Intl.DateTimeFormat) => formatter.format(new Date(`${month}-01T00:00:00Z`));
const displayFinanceValue = (value: number | null) => value === null ? "Unavailable" : formatCurrency(value, Number.isInteger(value) ? 0 : 2);
const isOverspent = (point: FinanceTrendPoint) => point.expenses !== null && point.expenses > point.income;

function AnalysisCard({
    title,
    description,
    href,
    linkLabel,
    anchor,
    children,
    embedded = false,
}: {
    title: string;
    description: string;
    href: string;
    linkLabel: string;
    anchor: Ref<HTMLDivElement>;
    children: ReactNode;
    embedded?: boolean;
}) {
    const titleId = useId();

    return (
        <Card role="region" aria-labelledby={titleId} className={`min-w-0 h-full overflow-hidden p-4 sm:p-5 ${embedded ? "rounded-none border-0 bg-transparent shadow-none md:rounded-xl md:border md:bg-surface md:shadow-sm" : ""}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 id={titleId} className="text-sm font-semibold text-text-primary">{title}</h2>
                    <p className="mt-1 text-xs text-text-secondary">{description}</p>
                </div>
                <Link href={href} className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0">
                    {linkLabel}
                </Link>
            </div>
            <div ref={anchor} className="mt-5 space-y-3">{children}</div>
        </Card>
    );
}

export function IncomeExpensesChart({ embedded = false }: { embedded?: boolean } = {}) {
    const [range, setRange] = useState<FinanceTrendRange>(defaultFinanceTrendRange);
    const { data: points, error, refreshing, retry, anchor } = useDashboardWidget("financeTrend", "finance", true, range);

    return (
        <AnalysisCard
            title="Monthly Income, Expenses & Savings"
            description="Current month through today · INR"
            href="/finance"
            linkLabel="View Finance"
            anchor={anchor}
            embedded={embedded}
        >
            {!points ? (
                error ? (
                    <LoadError message="Unable to load your financial activity. Please try again." onRetry={retry} />
                ) : (
                    <SkeletonRegion label="Loading monthly income, expenses and savings">
                        <ChartSkeleton className="lg:h-62" />
                    </SkeletonRegion>
                )
            ) : (
                <>
                    <FinanceRefreshNotice
                        message={error ? "Your saved data is shown. Finance could not refresh. Please try again." : ""}
                        refreshing={refreshing}
                        onRetry={retry}
                    />
                    {points.length === 0 ? (
                        <div className="flex min-h-52 lg:min-h-62 flex-col justify-center gap-2 text-center">
                            <p className="text-sm font-medium text-text-primary">No income or expenses in this period</p>
                            <p className="text-sm text-text-secondary">
                                Record income or an expense in Finance to see your monthly totals here.
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="h-[clamp(12rem,55vw,16rem)] w-full min-w-0 lg:h-62">
                                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                                    <ComposedChart
                                        data={points}
                                        accessibilityLayer
                                        aria-label="Monthly income, ordinary expenses and savings in Indian rupees"
                                        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
                                    >
                                        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                                        <XAxis
                                            dataKey="month"
                                            tick={axis}
                                            axisLine={false}
                                            tickLine={false}
                                            minTickGap={16}
                                            interval="preserveStartEnd"
                                            tickFormatter={(month: string) => formatMonth(month, shortMonth)}
                                        />
                                        <YAxis
                                            width={64}
                                            domain={[0, "auto"]}
                                            tick={axis}
                                            axisLine={false}
                                            tickLine={false}
                                            tickFormatter={(value) => compactINR.format(Number(value))}
                                        />
                                        <Tooltip
                                            cursor={{ fill: "var(--surface-hover)" }}
                                            filterNull={false}
                                            labelFormatter={(month) => {
                                                if (typeof month !== "string") return "";
                                                return <>{formatMonth(month, fullMonth)}</>;
                                            }}
                                            formatter={(value) => displayFinanceValue(typeof value === "number" ? value : null)}
                                            contentStyle={tooltipStyle}
                                            labelStyle={tooltipLabelStyle}
                                            content={(props) => <div style={{ ...tooltipStyle, padding: 10 }}>
                                                <DefaultTooltipContent {...props} contentStyle={{ background: "transparent", border: 0, padding: 0 }} />
                                                <ExtraSpendingTooltipRow point={props.payload?.[0]?.payload} />
                                            </div>}
                                        />
                                        <Legend formatter={(value) => <span className="text-xs text-text-secondary">{value}</span>} />
                                        <Bar
                                            dataKey="income"
                                            name="Income"
                                            fill="var(--chart-income)"
                                            radius={[4, 4, 0, 0]}
                                            isAnimationActive={false}
                                        />
                                        <Bar
                                            dataKey="expenses"
                                            name="Expenses"
                                            fill="var(--chart-expenses)"
                                            radius={[4, 4, 0, 0]}
                                            isAnimationActive={false}
                                        >
                                            {points.map((point) => <Cell key={point.month} fill={isOverspent(point) ? "var(--chart-expenses-overspent)" : "var(--chart-expenses)"} />)}
                                        </Bar>
                                        <Line type="linear" dataKey="savings" name="Savings" stroke="var(--chart-savings)" strokeWidth={2}
                                            dot={{ r: 3, fill: "var(--chart-savings)", strokeWidth: 0 }} connectNulls={false} isAnimationActive={false} />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                            <div className="sr-only">
                                <table className="w-full text-left tabular-nums">
                                    <caption className="sr-only">Monthly income, ordinary expenses and savings in INR</caption>
                                    <thead>
                                        <tr>
                                            <th scope="col" className="py-2 pr-3">Month</th>
                                            <th scope="col" className="py-2 pr-3">Income</th>
                                            <th scope="col" className="py-2">Expenses</th>
                                            <th scope="col" className="py-2">Savings</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {points.map((point) => (
                                            <tr key={point.month} className="border-t border-border-subtle">
                                                <th scope="row" className="py-2 pr-3 font-normal">{formatMonth(point.month, fullMonth)}</th>
                                                <td className="py-2 pr-3">{displayFinanceValue(point.income)}</td>
                                                <td className="py-2 pr-3">{displayFinanceValue(point.expenses)}{isOverspent(point) && " · Expenses exceeded income"}</td>
                                                <td className="py-2">{displayFinanceValue(point.savings)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </>
            )}
            <TrendRangeChips label="Finance chart range" value={range} onChange={setRange} />
        </AnalysisCard>
    );
}

export function WeightTrendChart({ embedded = false }: { embedded?: boolean } = {}) {
    const [range, setRange] = useState<FinanceTrendRange>("3M");
    const { data: measurements, error, retry, anchor } = useDashboardWidget("weightTrend", "health", true, range);

    return (
        <AnalysisCard
            title="Weight trend"
            description={`${range === "All" ? "All recorded history" : `${range} · through today`} · recorded body weight in kg`}
            href="/health"
            linkLabel="View Health"
            anchor={anchor}
            embedded={embedded}
        >
            {!measurements || error ? (
                error ? (
                    <LoadError message="Unable to load your weight measurements. Please try again." onRetry={retry} />
                ) : (
                    <SkeletonRegion label="Loading weight measurements">
                        <ChartSkeleton className="lg:h-60" />
                    </SkeletonRegion>
                )
            ) : measurements.length < 2 ? (
                <div className="flex min-h-48 lg:min-h-60 flex-col justify-center gap-2 text-center">
                    <p className="text-sm font-medium text-text-primary">
                        {measurements.length === 0 ? "No weight measurements in this period" : "One weight measurement recorded"}
                    </p>
                    <p className="text-sm text-text-secondary">
                        Record weight on at least two different days in Health to see a trend.
                    </p>
                </div>
            ) : (
                <>
                    <div className="h-[clamp(12rem,58vw,17rem)] w-full min-w-0 lg:h-60">
                        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                            <LineChart
                                data={measurements}
                                accessibilityLayer
                                aria-label={`Recorded body weight for ${range === "All" ? "all available history" : range} in kilograms`}
                                margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
                            >
                                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                                <XAxis
                                    dataKey="date"
                                    tick={axis}
                                    axisLine={false}
                                    tickLine={false}
                                    minTickGap={28}
                                    tickFormatter={(value) => parseDateValue(String(value)).toLocaleDateString("en-IN", {
                                        day: "numeric",
                                        month: "short",
                                    })}
                                />
                                <YAxis
                                    width={72}
                                    domain={["auto", "auto"]}
                                    tick={axis}
                                    axisLine={false}
                                    tickLine={false}
                                    tickFormatter={(value) => `${formatHealthNumber(Number(value))} kg`}
                                />
                                <Tooltip
                                    cursor={{ stroke: "var(--border)" }}
                                    labelFormatter={(value) => formatDateDisplay(String(value))}
                                    formatter={(value) => `${formatHealthNumber(Number(value))} kg`}
                                    contentStyle={tooltipStyle}
                                    labelStyle={tooltipLabelStyle}
                                />
                                <Legend formatter={(value) => <span className="text-xs text-text-secondary">{value}</span>} />
                                <Line
                                    type="linear"
                                    dataKey="weightKg"
                                    name="Weight (kg)"
                                    stroke="var(--brand)"
                                    strokeWidth={2}
                                    dot={{ r: 3, fill: "var(--brand)", strokeWidth: 0 }}
                                    connectNulls
                                    isAnimationActive={false}
                                />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="sr-only">
                        <table className="w-full text-left tabular-nums">
                            <caption className="sr-only">Recorded weight measurements in kilograms</caption>
                            <thead>
                                <tr>
                                    <th scope="col" className="py-2 pr-3">Date</th>
                                    <th scope="col" className="py-2">Weight</th>
                                </tr>
                            </thead>
                            <tbody>
                                {measurements.map((point) => (
                                    <tr key={point.date} className="border-t border-border-subtle">
                                        <th scope="row" className="py-2 pr-3 font-normal">{formatDateDisplay(point.date)}</th>
                                        <td className="py-2">{formatHealthNumber(point.weightKg)} kg</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
            <TrendRangeChips label="Weight chart range" value={range} onChange={setRange} />
        </AnalysisCard>
    );
}

export function OverviewAnalysis() {
    return (
        <div className="grid min-w-0 items-stretch gap-4 xl:grid-cols-2">
            <IncomeExpensesChart />
            <WeightTrendChart />
        </div>
    );
}
