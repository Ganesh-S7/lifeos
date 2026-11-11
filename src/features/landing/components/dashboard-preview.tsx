import type { ReactNode } from "react";
import { BarChart3, BriefcaseBusiness, Check, CircleCheck, Flag, HeartPulse, LayoutDashboard, WalletCards } from "lucide-react";
import styles from "./landing-page.module.css";

function Panel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
    return <section className={`min-w-0 rounded-xl border border-border bg-surface p-3 sm:p-4 ${className}`}>
        <h3 className="mb-3 text-xs font-semibold sm:text-sm">{title}</h3>{children}
    </section>;
}

function FinanceChart() {
    const months = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];
    const expenses = [67, 78, 60, 74, 69, 72];
    return <>
        <p className="sr-only">Sample monthly income ₹34,800, expenses ₹30,200 and savings ₹4,600.</p>
        <svg viewBox="0 0 340 124" className="w-full" aria-hidden="true">
            {[20, 55, 90].map(y => <line key={y} x1="5" x2="335" y1={y} y2={y} className="stroke-border" strokeDasharray="3 4" />)}
            {months.map((month, i) => <g key={month}>
                <rect x={17 + i * 55} y="12" width="13" height="83" rx="3" fill="var(--chart-income)" />
                <rect x={33 + i * 55} y={95 - expenses[i]} width="13" height={expenses[i]} rx="3" fill="var(--chart-expenses)" />
                <text x={31 + i * 55} y="119" textAnchor="middle" className="fill-text-secondary text-[10px]">{month}</text>
            </g>)}
            <polyline points="31,79 86,90 141,72 196,86 251,81 306,84" fill="none" stroke="var(--chart-savings)" strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
        <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[10px] text-text-secondary">
            {[["Income", "bg-chart-income"], ["Expenses", "bg-chart-expenses"], ["Savings", "bg-chart-savings"]].map(([label, color]) => <span key={label} className="inline-flex items-center gap-1"><span className={`size-2 rounded-sm ${color}`} />{label}</span>)}
        </div>
    </>;
}

export function DashboardPreview() {
    return <div role="group" aria-label="LifeOS dashboard preview using sample data" className={`${styles.showcase} overflow-hidden rounded-2xl border border-border bg-surface text-text-primary`}>
        <div className="flex min-h-11 items-center justify-between gap-2 border-b border-border-subtle px-3 sm:px-5">
            <span className="inline-flex items-center gap-2 text-xs font-semibold"><BarChart3 className="size-4 text-primary" aria-hidden="true" /> LifeOS <span className="hidden font-normal text-text-muted sm:inline">/ Overview</span></span>
            <span className="rounded-full bg-primary-subtle px-2 py-1 text-[10px] font-medium text-primary">Demo workspace</span>
        </div>
        <div className="flex">
            <aside aria-label="Sample workspace modules" className="hidden w-36 shrink-0 border-r border-border-subtle bg-surface px-3 py-5 md:block">
                <p className="mb-4 px-2 text-[9px] font-semibold tracking-widest text-text-muted uppercase">Workspace</p>
                {[["Overview", LayoutDashboard], ["Finance", WalletCards], ["Health", HeartPulse], ["Career", BriefcaseBusiness], ["Goals & Habits", Flag]].map(([name, Icon]) => {
                    const Symbol = Icon as typeof Flag;
                    return <div key={String(name)} className={`mb-1 flex items-center gap-2 rounded-lg px-2 py-2.5 text-[11px] ${name === "Overview" ? "bg-primary-subtle font-medium text-primary" : "text-text-secondary"}`}><Symbol className="size-3.5 shrink-0" aria-hidden="true" />{String(name)}</div>;
                })}
            </aside>
            <div className="min-w-0 flex-1 bg-background p-3 sm:p-5">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-1">
                    <div><p className="text-[10px] text-text-secondary">A little clarity for your day</p><p className="mt-1 text-base font-semibold tracking-tight sm:text-xl">Good morning, Alex.</p></div>
                    <span className="text-[10px] text-text-muted">Monday · 16 November</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[["Monthly spending", "₹30,200", "Ordinary expenses"], ["Net cash flow", "₹4,600", "Income less expenses"], ["Latest weight", "73.8 kg", "Recorded today"], ["Sleep", "8 hrs", "Recorded today"]].map(([label, value, note]) => <div key={label} className="min-w-0 rounded-xl border border-border bg-surface p-3"><p className="text-[10px] text-text-secondary">{label}</p><p className="mt-1 text-lg font-semibold tracking-tight sm:text-xl">{value}</p><p className="mt-1 text-[9px] text-text-muted">{note}</p></div>)}
                </div>
                <p className="my-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-text-secondary"><span className="font-medium text-text-primary">Latest measurements</span><span>6,400 steps</span><span>2.2 L water</span><span>90 g protein</span></p>
                <div className="grid gap-3 sm:grid-cols-2">
                    <Panel title="Spending overview">
                        <div className="flex items-center gap-4">
                            <svg viewBox="0 0 100 100" className="size-20 shrink-0 sm:size-24" aria-hidden="true">
                                <circle cx="50" cy="50" r="36" fill="none" className="stroke-border-subtle" strokeWidth="13" />
                                {[{ color: "var(--chart-income)", dash: "105 227", offset: "0" }, { color: "var(--chart-expenses)", dash: "60 227", offset: "-107" }, { color: "var(--chart-savings)", dash: "38 227", offset: "-169" }].map(({ color, dash, offset }) => <circle key={color} cx="50" cy="50" r="36" fill="none" stroke={color} strokeWidth="13" strokeDasharray={dash} strokeDashoffset={offset} transform="rotate(-90 50 50)" />)}
                                <text x="50" y="48" textAnchor="middle" className="fill-text-muted text-[8px]">This month</text><text x="50" y="61" textAnchor="middle" className="fill-text-primary text-[11px] font-semibold">₹30.2k</text>
                            </svg>
                            <dl className="min-w-0 flex-1 space-y-2 text-[10px] text-text-secondary">{[["Rent", "₹14,000"], ["Groceries", "₹8,000"], ["Everyday", "₹5,200"], ["Other", "₹3,000"]].map(([name, value]) => <div key={name} className="flex flex-wrap justify-between gap-x-2"><dt>{name}</dt><dd className="font-medium text-text-primary">{value}</dd></div>)}</dl>
                        </div>
                    </Panel>
                    <Panel title="Today’s Habits">
                        <p className="mb-3 text-[10px] text-text-secondary">1 of 3 complete · A steady start</p>
                        {["Read for 20 minutes", "Take a walk", "Practise a new skill"].map((name, i) => <div key={name} className="flex items-center gap-2 border-t border-border-subtle py-2"><span className={`grid size-5 shrink-0 place-items-center rounded-md border ${i === 0 ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{i === 0 && <Check className="size-3" aria-hidden="true" />}</span><span className="text-[11px]">{name}<span className="ml-1 text-[9px] text-text-muted">{i === 0 ? "Done" : "Today"}</span></span></div>)}
                    </Panel>
                    <Panel title="Monthly income, expenses & savings"><FinanceChart /></Panel>
                    <Panel title="Weight trend">
                        <p className="sr-only">Sample recorded weight trend: from 75.2 to 73.8 kilograms.</p>
                        <svg viewBox="0 0 340 124" className="w-full" aria-hidden="true">
                            {[20, 55, 90].map(y => <line key={y} x1="5" x2="335" y1={y} y2={y} className="stroke-border" strokeDasharray="3 4" />)}
                            <polyline points="12,22 52,38 92,31 132,61 172,52 212,79 252,70 292,88 328,94" fill="none" stroke="var(--chart-income)" strokeWidth="2.5" strokeLinejoin="round" />
                            {[[12, 22], [52, 38], [92, 31], [132, 61], [172, 52], [212, 79], [252, 70], [292, 88], [328, 94]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3" fill="var(--chart-income)" />)}
                            <text x="12" y="119" className="fill-text-secondary text-[10px]">Sep</text><text x="162" y="119" className="fill-text-secondary text-[10px]">Oct</text><text x="310" y="119" className="fill-text-secondary text-[10px]">Nov</text>
                        </svg>
                        <p className="mt-2 text-center text-[10px] text-text-secondary">Recorded body weight · kg</p>
                    </Panel>
                    <Panel title="Open Goals"><div className="space-y-3">
                        <div><p className="text-[11px] font-medium">Build a walking routine</p><p className="mt-1 text-[10px] text-text-secondary">12.5 / 20 km</p><div className="mt-1.5 h-1 rounded-full bg-border-subtle" aria-hidden="true"><div className="h-full w-[62.5%] rounded-full bg-primary" /></div></div>
                        <div className="border-t border-border-subtle pt-2"><p className="text-[11px] font-medium">Refresh my portfolio</p><p className="mt-1 text-[10px] text-text-secondary">1 of 2 milestones complete</p></div>
                        <div className="border-t border-border-subtle pt-2"><p className="text-[11px] font-medium">Create a quiet reading nook</p><p className="mt-1 text-[10px] text-text-secondary">Outcome-based · In progress</p></div>
                    </div></Panel>
                    <Panel title="Career snapshot"><div className="mb-3 flex gap-6"><div><p className="text-xl font-semibold">3</p><p className="text-[10px] text-text-secondary">Active applications</p></div><div><p className="text-xl font-semibold">2</p><p className="text-[10px] text-text-secondary">Applied in 7 days</p></div></div>
                        {[["Northstar Studio", "Product designer", "Interview"], ["Acme Labs", "UX designer", "Applied"]].map(([company, role, status]) => <div key={company} className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle py-2"><div><p className="text-[11px] font-medium">{company}</p><p className="text-[10px] text-text-secondary">{role}</p></div><span className="rounded-full bg-primary-subtle px-2 py-1 text-[9px] text-primary">{status}</span></div>)}
                    </Panel>
                    <Panel title="Recent Activity" className="sm:col-span-2"><div className="grid gap-3 sm:grid-cols-3">
                        {[[CircleCheck, "Reading habit completed", "Habits · Today"], [BriefcaseBusiness, "Northstar → Interview", "Career · Today"], [WalletCards, "Groceries recorded", "Finance · Yesterday"]].map(([Icon, title, note]) => { const Symbol = Icon as typeof Flag; return <div key={String(title)} className="flex items-start gap-2"><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-subtle text-primary"><Symbol className="size-3.5" aria-hidden="true" /></span><div><p className="text-[11px] font-medium">{String(title)}</p><p className="mt-1 text-[10px] text-text-muted">{String(note)}</p></div></div>; })}
                    </div></Panel>
                </div>
            </div>
        </div>
    </div>;
}
