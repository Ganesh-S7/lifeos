"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { TodayHabitsPreview } from "./dashboard-previews";
import { IncomeExpensesChart, WeightTrendChart } from "./overview-analysis";
import { SpendingOverview } from "./spending-overview";

const tabs = ["Spending", "Income & Expenses", "Weight"] as const;
const subscribe = (listener: () => void) => {
    const media = window.matchMedia("(min-width: 768px)");
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
};
const desktopSnapshot = () => window.matchMedia("(min-width: 768px)").matches;

/** One instance per chart. Hidden mobile panels remain mounted so both widget
 * data and range selections survive tab changes. Their existing observers defer
 * the first request until a panel becomes visible near the viewport.
 */
export function DashboardAnalytics() {
    const id = useId();
    const [active, setActive] = useState(0);
    const desktop = useSyncExternalStore(subscribe, desktopSnapshot, () => false);
    const charts = [<SpendingOverview key="spending" embedded />, <IncomeExpensesChart key="income" embedded />, <WeightTrendChart key="weight" embedded />];
    const placement = [
        "md:order-1 @min-[800px]:self-stretch @min-[800px]:col-span-13",
        "md:order-3 @min-[800px]:col-span-20 xl:@min-[800px]:col-span-10",
        "md:order-4 @min-[800px]:col-span-20 xl:@min-[800px]:col-span-10",
    ];
    return <div className="grid min-w-0 grid-cols-1 gap-4 lg:gap-y-8 @min-[800px]:grid-cols-20">
        <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface shadow-sm md:contents">
            <div role="tablist" aria-label="Dashboard analytics" className="grid grid-cols-[1fr_1.6fr_1fr] gap-1 border-b border-border-subtle p-2 md:hidden">
                {tabs.map((label, index) => <button key={label} id={`${id}-tab-${index}`} type="button" role="tab"
                    aria-selected={active === index} aria-controls={`${id}-panel-${index}`} tabIndex={active === index ? 0 : -1}
                    className={`min-h-11 min-w-0 rounded-md px-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-primary ${active === index ? "bg-primary/10 text-primary" : "text-text-secondary hover:bg-surface-hover"}`}
                    onClick={() => setActive(index)} onKeyDown={(event) => {
                        const next = event.key === "Home" ? 0 : event.key === "End" ? 2
                            : event.key === "ArrowRight" ? (index + 1) % 3 : event.key === "ArrowLeft" ? (index + 2) % 3 : undefined;
                        if (next === undefined) return;
                        event.preventDefault(); setActive(next);
                        document.getElementById(`${id}-tab-${next}`)?.focus();
                    }}>{label}</button>)}
            </div>
            {charts.map((chart, index) => <div key={tabs[index]} id={`${id}-panel-${index}`}
                role={desktop ? undefined : "tabpanel"} aria-labelledby={desktop ? undefined : `${id}-tab-${index}`}
                tabIndex={desktop ? undefined : 0}
                className={`${active === index ? "block" : "hidden"} min-w-0 motion-safe:animate-[dashboard-analytics-enter_150ms_ease-out] focus-visible:outline-2 focus-visible:outline-primary md:block ${placement[index]}`}>
                {chart}
            </div>)}
        </div>
        <div className="min-w-0 md:order-2 @min-[800px]:self-stretch @min-[800px]:col-span-7"><TodayHabitsPreview /></div>
    </div>;
}
