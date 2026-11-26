"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { CategoryIcon } from "../category-icon";
import { categoryNameKey } from "../../utils/expense-categories";
import { formatCurrency } from "@/lib/utils/currency";

export function CategoryBreakdownChart({ data }: { data: { category: string; amount: number }[] }) {
    const [expanded, setExpanded] = useState(false);
    const id = useId();
    const ranked = [...data].sort((a,b)=>b.amount-a.amount || categoryNameKey(a.category).localeCompare(categoryNameKey(b.category)) || a.category.localeCompare(b.category));
    const total = ranked.reduce((sum,item)=>sum+item.amount,0);
    const visible = expanded ? ranked : ranked.slice(0,10);
    return <section className="min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold text-text-primary">Spending by category</h2><Link href="/finance/expenses" className="text-xs text-primary hover:underline">Manage expenses</Link></div>
        <p className="mt-1 text-xs text-text-secondary">Where your money goes this month</p>
        {!ranked.length ? <p className="py-10 text-center text-sm text-text-muted">No expenses recorded this month yet.</p> : <ul id={id} className="mt-5 space-y-4">
            {visible.map(item=>{const percent=total>0?item.amount/total*100:0;return <li key={item.category} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-xs">
                <span className="flex min-w-0 items-start gap-2 text-text-secondary"><CategoryIcon category={item.category}/><span className="min-w-0 wrap-anywhere">{item.category}</span></span>
                <span className="text-right tabular-nums text-text-primary">{formatCurrency(item.amount)} <span className="ml-2 inline-block min-w-12 text-text-muted">{new Intl.NumberFormat("en-IN",{maximumFractionDigits:1}).format(percent)}%</span></span>
                <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-surface-elevated" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{width:`${percent}%`}}/></div>
            </li>})}
        </ul>}
        {ranked.length>10 && <button type="button" aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(!expanded)} className="mt-3 min-h-11 text-xs font-medium text-primary hover:underline">{expanded?"Show top 10 categories":`View all categories (${ranked.length})`}</button>}
    </section>;
}
