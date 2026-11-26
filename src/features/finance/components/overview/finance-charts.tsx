"use client";

import {
    Area,
    AreaChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { FinanceCashFlow } from "./finance-cash-flow";
import type { FinancialPositionSnapshot } from "../../types/finance";
import { formatDateDisplay } from "@/lib/utils/date";
import { formatCurrency } from "@/lib/utils/currency";

import { ChartPanel } from "@/components/ui/chart-switcher";

import type { FinanceChartPoint } from "../../utils/finance-chart-data";

export function FinanceCharts({ data, owner, revision, positionHistory, today = new Date() }: { data: FinanceChartPoint[]; owner?: string; revision?: number; positionHistory?: FinancialPositionSnapshot[]; today?: Date }) {
    const hasPosition = data.some((point) => point.netWorth !== null);
    const now = today;
    const windowStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const monthlyPositions = new Map<string, FinancialPositionSnapshot>();
    for (const point of [...(positionHistory ?? [])].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))) {
        const date = new Date(point.recordedAt);
        if (date >= windowStart && date <= now) monthlyPositions.set(`${date.getFullYear()}-${date.getMonth()}`, point);
    }
    const positions = positionHistory ? [...monthlyPositions.values()] : undefined;
    const single = positions?.length === 1 ? positions[0] : undefined;
    const axis = { fill: "var(--text-muted)", fontSize: 11 };
    return (
        <div className="contents md:grid md:min-w-0 md:gap-4 xl:grid-cols-2">
            <ChartPanel value="net-worth">
                <section className="min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-5">
                    <h2 className="text-sm font-semibold text-text-primary">Net worth trend</h2>
                    <p className="mt-1 text-xs text-text-secondary">Your financial position over six months</p>
                    <div className="mt-5 h-64 w-full min-w-0 lg:h-72">
                        {single ? <div className="flex h-full flex-col justify-center gap-2 text-sm text-text-secondary"><p className="text-2xl font-semibold text-text-primary">{formatCurrency(single.bank + single.investments - single.debt)}</p><p>Recorded {formatDateDisplay(single.recordedAt.slice(0,10))}</p><p>Another monthly snapshot is needed to show a trend.</p></div> : (positions ? positions.length >= 2 : hasPosition) ? (
                            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                                <AreaChart data={data} margin={{ left: -14, right: 8 }}>
                                    <defs>
                                        <linearGradient id="worth" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.25} />
                                            <stop offset="100%" stopColor="var(--brand)" stopOpacity={0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                                    <XAxis dataKey="month" tick={axis} axisLine={false} tickLine={false} />
                                    <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={(value) => `₹${Math.round(value / 1000)}k`} />
                                    <Tooltip
                                        cursor={{ stroke: "var(--border)" }}
                                        formatter={(value) => value == null ? "Unavailable" : formatCurrency(Number(value))}
                                        contentStyle={{
                                            backgroundColor: "var(--surface-elevated)",
                                            border: "1px solid var(--border)",
                                            borderRadius: "12px",
                                            color: "var(--text-primary)",
                                            fontSize: 12,
                                            boxShadow: "none",
                                        }}
                                        labelStyle={{
                                            color: "var(--text-secondary)",
                                            marginBottom: 4,
                                        }}
                                    />
                                    <Area
                                        dataKey="netWorth"
                                        name="Net worth"
                                        stroke="var(--brand)"
                                        strokeWidth={2.5}
                                        fill="url(#worth)"
                                        dot={{ r: 3 }}
                                        connectNulls={false}
                                    />
                                </AreaChart>
                            </ResponsiveContainer>
                        ) : (
                            <p className="flex h-full items-center justify-center text-sm text-text-muted">
                                No financial position history yet. Historical net-worth data will appear after the first snapshot.
                            </p>
                        )}
                    </div>
                    <p className="mt-3 text-xs text-text-muted">
                        {single ? "Latest recorded monthly snapshot. No historical values are fabricated."
                            : "Recorded monthly positions only; gaps indicate unavailable history. The latest point uses current records."}
                    </p>
                </section>
            </ChartPanel>
            <ChartPanel value="cash-flow"><FinanceCashFlow owner={owner} revision={revision} /></ChartPanel>
        </div>
    );
}
