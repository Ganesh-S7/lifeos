"use client";

import Link from "next/link";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CategoryIcon } from "../category-icon";
import { categoryNameKey } from "../../utils/expense-categories";
import { formatCurrency } from "@/lib/utils/currency";

type SpendingCategory = { category: string; amount: number };

function CategoryList({ items, total, label }: { items: SpendingCategory[]; total: number; label: string }) {
    return <ul aria-label={label} className="space-y-4">
        {items.map(item => {
            const percent = total > 0 ? item.amount / total * 100 : 0;
            return <li key={item.category} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-xs">
                <span className="flex min-w-0 items-start gap-2 text-text-secondary"><CategoryIcon category={item.category} /><span className="min-w-0 wrap-anywhere">{item.category}</span></span>
                <span className="text-right tabular-nums text-text-primary">{formatCurrency(item.amount)} <span className="ml-2 inline-block min-w-12 text-text-muted">{new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(percent)}%</span></span>
                <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-surface-elevated" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} /></div>
            </li>;
        })}
    </ul>;
}

export function CategoryBreakdownChart({ data }: { data: SpendingCategory[] }) {
    const ranked = [...data].sort((a, b) => b.amount - a.amount || categoryNameKey(a.category).localeCompare(categoryNameKey(b.category)) || a.category.localeCompare(b.category));
    const total = ranked.reduce((sum, item) => sum + item.amount, 0);
    return <section className="min-w-0 h-full rounded-xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold text-text-primary">Spending by category</h2><Link href="/finance/expenses" className="text-xs text-primary hover:underline">Manage expenses</Link></div>
        <p className="mt-1 text-xs text-text-secondary">Where your money goes this month</p>
        {!ranked.length ? <p className="py-10 text-center text-sm text-text-muted">No expenses recorded this month yet.</p> : <>
            <div className="mt-5"><CategoryList items={ranked.slice(0, 6)} total={total} label="Spending category preview" /></div>
            <Dialog>
                <DialogTrigger className="mt-3 min-h-11 rounded-sm text-xs font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                    View all categories ({ranked.length})
                </DialogTrigger>
                <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden">
                    <DialogHeader>
                        <DialogTitle>Spending by category</DialogTitle>
                        <DialogDescription>All {ranked.length} categories · this month. Total spending: {formatCurrency(total)}.</DialogDescription>
                    </DialogHeader>
                    <div tabIndex={0} role="region" aria-label="All spending categories" className="mt-5 min-h-0 overflow-y-auto overscroll-contain pr-2 pb-1 focus-visible:outline-2 focus-visible:outline-primary">
                        <CategoryList items={ranked} total={total} label="All spending category totals" />
                    </div>
                </DialogContent>
            </Dialog>
        </>}
    </section>;
}
