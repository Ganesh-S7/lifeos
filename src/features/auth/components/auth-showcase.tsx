"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, CircleCheck, Flag, LayoutDashboard, Pause, Play } from "lucide-react";
import { subscribeShowcaseAutoplay } from "./showcase-autoplay";
import styles from "./auth-presentation.module.css";

const slides = ["LifeOS Overview", "Goals & Habits", "Finance & Health"];

function MiniPanel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
    return <div className={`${styles.miniPanel} min-w-0 rounded-xl border border-border-subtle bg-surface/80 p-3 ${className}`}>
        <p className="mb-2 text-[11px] font-medium text-text-secondary">{title}</p>{children}
    </div>;
}

function MoneyChart() {
    return <svg viewBox="0 0 200 70" className="w-full" role="img" aria-label="Sample income and expense chart, June to November">
        {[18, 40, 62].map(y => <line key={y} x1="2" x2="198" y1={y} y2={y} stroke="var(--border)" strokeDasharray="3 4" />)}
        {[38, 42, 35, 41, 36, 43].map((expense, i) => <g key={i}><rect x={9 + i * 33} y="12" width="9" height="50" rx="2" fill="var(--chart-income)" /><rect x={20 + i * 33} y={62 - expense} width="9" height={expense} rx="2" fill="var(--chart-expenses)" /></g>)}
    </svg>;
}

function HealthChart() {
    return <svg viewBox="0 0 200 70" className="w-full" role="img" aria-label="Sample recorded weight trend, from 75.2 to 73.8 kilograms">
        {[18, 40, 62].map(y => <line key={y} x1="2" x2="198" y1={y} y2={y} stroke="var(--border)" strokeDasharray="3 4" />)}
        <path d="M4 12 L34 24 L64 19 L96 40 L126 34 L158 48 L196 56" fill="none" stroke="var(--brand)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {[[4, 12], [34, 24], [64, 19], [96, 40], [126, 34], [158, 48], [196, 56]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.5" fill="var(--brand)" />)}
    </svg>;
}

function GoalProgress() {
    return <div className={styles.goalProgress}>
        <div className="flex items-center gap-2"><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-subtle text-primary"><Flag className="size-3.5" aria-hidden="true" /></span><p className="text-xs font-medium">Build a walking routine</p></div>
        <div className="mt-3 flex justify-between gap-2 text-[11px]"><span className="text-text-secondary">12.5 of 20 km</span><span className="font-medium text-primary">62.5%</span></div>
        <div className="mt-2 h-1.5 rounded-full bg-border-subtle" aria-hidden="true"><div className="h-full w-[62.5%] rounded-full bg-primary" /></div>
    </div>;
}

function WeeklyHabits() {
    return <div className={styles.weeklyHabits}>
        <div className="mb-3 flex justify-between gap-2 text-xs"><span className="font-medium">Read for 20 minutes</span><span className="text-text-secondary">4 / 5 this week</span></div>
        <div className="grid grid-cols-7 gap-2" aria-label="Sample week: completed Monday, Tuesday, Thursday and Friday">
            {["M", "T", "W", "T", "F", "S", "S"].map((day, i) => <div key={i} className="text-center"><p className="mb-1.5 text-[10px] text-text-muted">{day}</p><span className={`mx-auto grid aspect-square max-w-9 place-items-center rounded-lg border ${[0, 1, 3, 4].includes(i) ? "border-primary/25 bg-primary-subtle text-primary" : "border-border-subtle bg-background text-text-muted"}`}>{[0, 1, 3, 4].includes(i) ? <Check className="size-3.5" aria-hidden="true" /> : <span className="size-1 rounded-full bg-border" />}</span></div>)}
        </div>
    </div>;
}

function OverviewSlide() {
    return <div className={`${styles.slideContent} space-y-3`}>
        <div className={`${styles.overviewStats} grid grid-cols-3 gap-2`}>{[["Cash flow", "₹4,600"], ["Latest weight", "73.8 kg"], ["Habits today", "1 of 3"]].map(([label, value]) => <div key={label} className="rounded-xl bg-primary-subtle/60 p-2.5"><p className="text-[10px] text-text-secondary">{label}</p><p className="mt-1 text-base font-semibold tracking-tight">{value}</p></div>)}</div>
        <div className="grid grid-cols-2 gap-3"><MiniPanel title="Income & expenses"><MoneyChart /></MiniPanel><MiniPanel title="Weight trend"><HealthChart /></MiniPanel></div>
        <div className={`${styles.overviewFooter} grid grid-cols-2 gap-3`}>
            <div className="flex min-w-0 items-start gap-2 rounded-xl border border-border-subtle p-3"><CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" /><div><p className="text-[11px] font-medium">Today’s Habits</p><p className="mt-1 text-[10px] text-text-secondary">Read · Completed</p></div></div>
            <div className="flex min-w-0 items-start gap-2 rounded-xl border border-border-subtle p-3"><Flag className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /><div><p className="text-[11px] font-medium">Open Goals</p><p className="mt-1 text-[10px] text-text-secondary">Walking · 12.5 / 20 km</p></div></div>
        </div>
    </div>;
}

function GoalsSlide() {
    return <div className={`${styles.slideContent} space-y-3`}><MiniPanel title="A goal worth making time for"><GoalProgress /></MiniPanel><MiniPanel title="Small steps, a steady rhythm"><WeeklyHabits /></MiniPanel><p className="flex items-center gap-2 text-[11px] text-text-secondary"><CircleCheck className="size-3.5 text-success" aria-hidden="true" /> Track the week. Keep your progress in view.</p></div>;
}

function FinanceHealthSlide() {
    return <div className={`${styles.slideContent} space-y-3`}>
        <div className="grid grid-cols-2 gap-3"><MiniPanel title="Income & expenses"><MoneyChart /><div className="mt-1 flex flex-wrap gap-x-2 text-[10px] text-text-secondary"><span>Income ₹34,800</span><span>Expenses ₹30,200</span></div></MiniPanel><MiniPanel title="Recorded weight"><HealthChart /><p className="mt-1 text-[10px] text-text-secondary">Latest · 73.8 kg</p></MiniPanel></div>
        <MiniPanel title="Spending overview"><div className="flex items-center gap-4"><div className={styles.spendingRing} aria-hidden="true"><span>₹30.2k</span></div><dl className="min-w-0 flex-1 space-y-2 text-[11px]">{[["Rent", "₹14,000"], ["Groceries", "₹8,000"], ["Everyday & other", "₹8,200"]].map(([label, value]) => <div key={label} className="flex justify-between gap-2"><dt className="text-text-secondary">{label}</dt><dd className="font-medium">{value}</dd></div>)}</dl></div></MiniPanel>
    </div>;
}

export function AuthShowcase() {
    const [active, setActive] = useState(0);
    const [paused, setPaused] = useState(false);
    const [announcement, setAnnouncement] = useState("");
    const element = useRef<HTMLElement>(null);
    const fill = useRef<HTMLSpanElement>(null);
    const autoplay = useRef<ReturnType<typeof subscribeShowcaseAutoplay>>(null);
    useEffect(() => {
        if (!element.current || !fill.current || typeof fill.current.animate !== "function") return;
        const clock = subscribeShowcaseAutoplay(element.current, fill.current, () => setActive(current => (current + 1) % slides.length));
        autoplay.current = clock;
        return () => {
            clock.dispose();
            autoplay.current = null;
        };
    }, []);
    function select(index: number) {
        setActive(index);
        setAnnouncement(`${slides[index]}, slide ${index + 1} of 3`);
        autoplay.current?.reset();
    }
    function move(offset: number) { select((active + offset + slides.length) % slides.length); }
    function onKeyDown(event: KeyboardEvent<HTMLElement>) {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); move(event.key === "ArrowLeft" ? -1 : 1); }
        if (event.key === "Home" || event.key === "End") { event.preventDefault(); select(event.key === "Home" ? 0 : slides.length - 1); }
    }
    return <section ref={element} className={styles.showcase} aria-label="LifeOS feature showcase" aria-roledescription="carousel" onKeyDown={onKeyDown}>
        <div className={`${styles.showcaseHeader} flex items-center justify-between gap-2 border-b border-border-subtle px-4 py-3`}><span className="inline-flex items-center gap-2 text-xs font-medium" aria-live="off"><LayoutDashboard className="size-3.5 text-primary" aria-hidden="true" />{slides[active]}</span><span className="text-[10px] text-text-muted">Sample data</span></div>
        <div className={styles.slideStack}>
            {[<OverviewSlide key="overview" />, <GoalsSlide key="goals" />, <FinanceHealthSlide key="finance-health" />].map((content, index) => <div key={index} className={styles.slide} data-active={active === index} aria-hidden={active !== index} inert={active !== index} role="group" aria-roledescription="slide" aria-label={`${index + 1} of 3: ${slides[index]}`}>{content}</div>)}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border-subtle px-2 py-1">
            <button type="button" className={styles.carouselButton} aria-label="Previous showcase slide" onClick={() => move(-1)}><ArrowLeft className="size-4" aria-hidden="true" /></button>
            <div className={styles.pagination}>
                {slides.map((name, index) => <button key={name} type="button" className={styles.indicator} aria-label={`Show ${name}`} aria-pressed={active === index} onClick={() => select(index)}><span aria-hidden="true" /></button>)}
                <span className={styles.activeIndicator} style={{ left: `${(active + 0.5) / slides.length * 100}%` }} aria-hidden="true">
                    <span ref={fill} className={styles.indicatorFill} />
                </span>
            </div>
            <div className="flex items-center"><button type="button" className={styles.carouselButton} aria-label={paused ? "Resume automatic slide rotation" : "Pause automatic slide rotation"} aria-pressed={paused} onClick={() => {
                setPaused(!paused);
                autoplay.current?.setPaused(!paused);
            }}>{paused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}</button><button type="button" className={styles.carouselButton} aria-label="Next showcase slide" onClick={() => move(1)}><ArrowRight className="size-4" aria-hidden="true" /></button></div>
        </div>
        <p className="sr-only">Use the slide buttons or Left and Right arrow keys to explore. Home selects the first slide; End selects the last.</p>
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
    </section>;
}
