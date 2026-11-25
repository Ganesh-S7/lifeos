"use client";

import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card, ChartSkeleton, LoadError, SkeletonRegion } from "@/components/ui";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FinanceComparison } from "@/features/finance/components/overview/finance-comparison";
import { FinanceRefreshNotice } from "@/features/finance/components/finance-refresh-notice";
import { formatCurrency } from "@/lib/utils/currency";
import { financeDashboardComparison, useDashboardSnapshot, useDashboardWidget } from "./dashboard-history";
import { spendingCategoryColours } from "../utils/category-colour";
import { CategoryIcon } from "@/features/finance/components/category-icon";

const percentageFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
type CategorySlice = { category: string; amount: number; fill: string };

function CategoryList({ items, total, label }: { items: CategorySlice[]; total: number; label: string }) {
    return <ul aria-label={label} className="min-w-0 space-y-3">
        {items.map((item) => <li key={item.category} className="flex items-start gap-2.5 text-xs">
            <span className="mt-[3px] size-2.5 shrink-0 rounded-sm ring-1 ring-inset ring-black/10 dark:ring-white/15"
                style={{ backgroundColor: item.fill }} aria-hidden="true" />
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="inline-flex min-w-0 items-start gap-1.5 text-text-secondary">
                    <CategoryIcon category={item.category} className="mt-px" />
                    <span className="min-w-0 wrap-anywhere">{item.category}</span>
                </span>
                <span className="min-w-0 wrap-anywhere tabular-nums text-text-primary">
                    {formatCurrency(item.amount)}
                    <span className="ml-2 text-text-muted">{percentageFormatter.format(total > 0 ? item.amount / total * 100 : 0)}%</span>
                </span>
            </div>
        </li>)}
    </ul>;
}

export function SpendingOverview({ embedded = false }: { embedded?: boolean } = {}) {
    const { data: categories, error, refreshing, retry } = useDashboardWidget("spending", "finance");
    const { finance: { data: finance } } = useDashboardSnapshot();
    const now = new Date();
    const total = categories?.reduce((sum, item) => sum + item.amount, 0) ?? 0;
    const slices = spendingCategoryColours(categories ?? []);

    return (
        <Card role="region" aria-label="Spending overview" className={`min-w-0 ${embedded ? "rounded-none border-0 bg-transparent shadow-none md:rounded-xl md:border md:bg-surface md:shadow-sm @min-[800px]:h-full" : ""}`}>
            <header className="flex flex-wrap items-center justify-between gap-x-3 border-b border-border-subtle px-4 py-1 sm:px-5">
                <h2 className="text-sm font-semibold text-text-primary">Spending overview</h2>
                <Link href="/finance/expenses" className="inline-flex min-h-11 items-center rounded-sm text-xs font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                    View expenses
                </Link>
            </header>
            <div className="space-y-3 px-4 py-3 sm:px-5">
                {!categories ? (
                    error ? (
                        <LoadError message="Unable to load your spending. Please try again." onRetry={retry} />
                    ) : (
                        <SkeletonRegion label="Loading spending by category"><ChartSkeleton /></SkeletonRegion>
                    )
                ) : (
                    <>
                        <FinanceRefreshNotice message={error ? "Saved records retained. Unable to refresh spending." : ""} refreshing={refreshing} onRetry={retry} />
                        <div>
                            <p className="text-xs text-text-secondary">
                                {now.toLocaleDateString("en-IN", { month: "long" })} · through today
                            </p>
                            <p className="mt-1 wrap-anywhere text-3xl font-semibold tracking-tight text-text-primary">
                                {formatCurrency(total)}
                            </p>
                            {finance && <FinanceComparison comparison={financeDashboardComparison(finance, "expenses")} period="vs previous period" />}
                        </div>
                        {categories.length === 0 ? (
                            <div className="flex items-center gap-2.5 rounded-lg bg-surface-subtle px-3 py-2.5 text-text-secondary">
                                <ReceiptText aria-hidden="true" className="size-4 shrink-0" />
                                <p className="text-sm">No expenses recorded this month yet.</p>
                            </div>
                        ) : (
                            <div className="grid min-w-0 items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                                <div className="group/donut relative isolate h-48 w-full min-w-0 sm:h-56">
                                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                                        <PieChart accessibilityLayer aria-label="Current month spending by category">
                                            <Pie
                                                data={slices}
                                                dataKey="amount"
                                                nameKey="category"
                                                innerRadius="58%"
                                                outerRadius="85%"
                                                paddingAngle={categories.length > 15 ? 0 : 1}
                                                stroke="var(--surface)"
                                                strokeWidth={1.5}
                                                isAnimationActive={false}
                                            />
                                            <Tooltip
                                                wrapperStyle={{ zIndex: 30, opacity: 1 }}
                                                formatter={(value) => formatCurrency(Number(value))}
                                                content={({ active, payload }) => {
                                                    const item = payload?.[0]?.payload as CategorySlice | undefined;
                                                    return active && item ? <div role="tooltip" className="max-w-60 rounded-xl border border-border p-3 text-xs text-text-primary"
                                                        style={{ backgroundColor: "var(--surface-elevated)", opacity: 1, boxShadow: "var(--shadow-md)" }}>
                                                        <div className="flex items-start gap-2">
                                                            <span aria-hidden="true" className="mt-1 size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: item.fill }} />
                                                            <span className="wrap-anywhere">{item.category}</span>
                                                        </div>
                                                        <p className="mt-1 tabular-nums">{formatCurrency(item.amount)} · {percentageFormatter.format(total > 0 ? item.amount / total * 100 : 0)}%</p>
                                                    </div> : null;
                                                }}
                                                contentStyle={{
                                                    backgroundColor: "var(--surface-elevated)",
                                                    border: "1px solid var(--border)",
                                                    borderRadius: 12,
                                                    color: "var(--text-primary)",
                                                    fontSize: 12,
                                                    boxShadow: "var(--shadow-md)",
                                                }}
                                                itemStyle={{ color: "var(--text-primary)" }}
                                            />
                                        </PieChart>
                                    </ResponsiveContainer>
                                    <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center group-has-[[role=tooltip]]/donut:invisible" aria-hidden="true" data-donut-centre>
                                        <span className="text-xl font-semibold text-text-primary">{categories.length}</span>
                                        <span className="text-xs text-text-secondary">{categories.length === 1 ? "category" : "categories"}</span>
                                    </div>
                                </div>
                                <div className="min-w-0 space-y-3">
                                    <CategoryList items={slices.slice(0, 6)} total={total} label="Spending category totals" />
                                    <Dialog>
                                        <DialogTrigger className="inline-flex min-h-11 items-center rounded-md px-1 text-xs font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                                            View all categories ({categories.length})
                                        </DialogTrigger>
                                        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden">
                                            <DialogHeader>
                                                <DialogTitle>Spending by category</DialogTitle>
                                                <DialogDescription>All {categories.length} categories · current month through today. Amounts and percentages of {formatCurrency(total)}.</DialogDescription>
                                            </DialogHeader>
                                            <div className="mt-5 min-h-0 overflow-y-auto overscroll-contain pr-2 pb-1" tabIndex={0} role="region" aria-label="All spending categories">
                                                <FinanceRefreshNotice message={error ? "Saved records retained. Unable to refresh spending." : ""} refreshing={refreshing} onRetry={retry} />
                                                <CategoryList items={slices} total={total} label="All spending category totals" />
                                            </div>
                                        </DialogContent>
                                    </Dialog>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </Card>
    );
}
