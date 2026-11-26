"use client";

import { useState } from "react";
import {
    CartesianGrid, Line, LineChart,
    ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Select } from "@/components/ui";
import { formatCurrency } from "@/lib/utils/currency";
import { formatMonthlyMoney } from "../format";
import { breakdownColumns, categoryAmount, monthLabel, type MonthlyRow } from "../calculations";
import type { MonthlyBreakdownData } from "../contracts";

const axis = { fill: "var(--text-muted)", fontSize: 11 };
const tooltipStyle = {
    backgroundColor: "var(--surface-elevated)", border: "1px solid var(--border)",
    borderRadius: 8, color: "var(--text-primary)", fontSize: 12, boxShadow: "none",
};
const money = (value: unknown) => value === null || value === undefined ? "Unavailable" : formatMonthlyMoney(Number(value));

export function MonthlyCategoryTrend({ data, rows }: { data: MonthlyBreakdownData; rows: MonthlyRow[] }) {
    const [selectedCategory, setSelectedCategory] = useState("Groceries");
    const columns = breakdownColumns(data, rows);
    const category = columns.includes(selectedCategory) ? selectedCategory : columns[0];
    const points = rows.map((row) => ({
        ...row, label: monthLabel(row.month),
        category: row.source === "unavailable" ? null : categoryAmount(row.categories, category),
    }));
    const available = rows.some((row) => row.source !== "unavailable");

    return (
            <section aria-labelledby="monthly-category-title" className="min-w-0 h-full rounded-xl border border-border bg-surface p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <h2 id="monthly-category-title" className="text-sm font-semibold text-text-primary">Monthly category trend</h2>
                    <Select
                        id="monthly-category-trend"
                        label="Category trend"
                        value={category}
                        options={columns.map((name) => ({ label: name, value: name }))}
                        onChange={(value) => { if (value) setSelectedCategory(value); }}
                        className="w-40 max-w-full"
                    />
                </div>
                {available ? (
                    <div role="region" aria-label={`${category} spending chart`} className="mt-4 h-60 w-full min-w-0">
                        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                            <LineChart data={points} accessibilityLayer margin={{ top: 8, left: 0, right: 16 }}>
                                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                                <XAxis
                                    dataKey="label"
                                    tick={axis}
                                    interval="preserveStartEnd"
                                    minTickGap={20}
                                    padding={{ left: 8, right: 8 }}
                                    axisLine={false}
                                    tickLine={false}
                                />
                                <YAxis tick={axis} width={68} tickFormatter={(value) => formatCurrency(Number(value))} axisLine={false} tickLine={false} />
                                <Tooltip formatter={money} contentStyle={tooltipStyle} labelStyle={{ color: "var(--text-secondary)" }} />
                                <Line dataKey="category" name={category} stroke="var(--brand)" strokeWidth={2} connectNulls={false} dot={{ r: 3 }} isAnimationActive={false} />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                ) : <p className="mt-5 text-sm text-text-muted">No monthly category history available yet.</p>}
                <p className="mt-2 text-xs text-text-muted">All available months are retained. Gaps mean unavailable history, not zero spending.</p>
            </section>
    );
}
