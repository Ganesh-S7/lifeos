import Link from "next/link";
import { ArrowDown, ArrowRight, BarChart3, BriefcaseBusiness, Check, CheckCheck, CircleCheck, Flag, HeartPulse, Layers3, WalletCards } from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { DashboardPreview } from "./dashboard-preview";
import { LandingMenu } from "./landing-menu";
import styles from "./landing-page.module.css";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary";
const primary = `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover ${focus}`;
const features = [
    { name: "Finance", Icon: WalletCards, tone: "bg-primary-subtle text-primary", headline: "Know where your money goes.",
        text: "Record income, expenses, transfers, and investments. Monitor your balances, spending patterns, and financial trends." },
    { name: "Health", Icon: HeartPulse, tone: "bg-danger-subtle text-danger", headline: "Make your everyday health visible.",
        text: "Track weight, steps, sleep, water, calories, and nutrition. Review your recorded measurements and health trends." },
    { name: "Career", Icon: BriefcaseBusiness, tone: "bg-warning-subtle text-warning-foreground", headline: "Keep your next move in sight.",
        text: "Track job applications through their journey. Manage application statuses and review your application activity." },
    { name: "Goals", Icon: Flag, tone: "bg-info-subtle text-info-foreground", headline: "Give your priorities a place.",
        text: "Set outcome-based, measurable, and milestone-based goals. Monitor progress and keep important priorities visible." },
    { name: "Habits", Icon: CircleCheck, tone: "bg-success-subtle text-success-foreground", headline: "Build a rhythm that works for you.",
        text: "Build daily or weekly routines. Track completion and review your consistency through a calendar." },
];

function Brand() {
    return <Link href="/" aria-label="LifeOS home" className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-sm ${focus}`}>
        <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground sm:size-8"><BarChart3 className="size-4" strokeWidth={2.2} aria-hidden="true" /></span>
        <span className="text-lg font-semibold tracking-tight">LifeOS</span>
    </Link>;
}

export function LandingPage() {
    return <div className={`${styles.page} min-h-screen bg-background text-text-primary`} id="top">
        <a href="#main-content" className="sr-only fixed left-4 top-3 z-60 rounded-lg bg-primary p-3 text-primary-foreground focus:not-sr-only">Skip to content</a>
        <header className="sticky top-0 z-40 border-b border-border-subtle bg-background/95 backdrop-blur-md">
            <div className="mx-auto flex min-h-18 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
                <Brand />
                <nav aria-label="Landing navigation" className="hidden items-center gap-7 text-sm text-text-secondary md:flex">
                    <a href="#overview" className={`rounded-sm hover:text-text-primary ${focus}`}>Overview</a>
                    <a href="#features" className={`rounded-sm hover:text-text-primary ${focus}`}>Features</a>
                    <a href="#why-lifeos" className={`rounded-sm hover:text-text-primary ${focus}`}>Why LifeOS</a>
                </nav>
                <div className="flex shrink-0 items-center gap-1 sm:gap-3 [&_button]:min-h-11 [&_button]:min-w-11">
                    <ThemeToggle />
                    <Link href="/login" className={`hidden min-h-11 items-center rounded-sm px-2 text-sm font-medium hover:text-primary md:inline-flex ${focus}`}>Sign In</Link>
                    <Link href="/signup" className={`inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover sm:px-4 sm:text-sm ${focus}`}>Get Started</Link>
                    <LandingMenu />
                </div>
            </div>
        </header>

        <main id="main-content">
            <section className={`${styles.hero} mx-auto max-w-6xl px-4 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pt-20`} aria-labelledby="hero-title">
                <div className={`${styles.entrance} grid items-end gap-7 lg:grid-cols-[1.1fr_1fr] lg:gap-12`}>
                    <div>
                        <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary">
                            <Layers3 className="size-3.5 text-primary" aria-hidden="true" /> Your personal operating system
                        </p>
                        <h1 id="hero-title" className="max-w-2xl text-[clamp(2.65rem,6vw,4.75rem)] leading-[1.06] font-semibold tracking-[-0.055em]">
                            Your life,<br />in <span className="text-primary">one place.</span>
                        </h1>
                    </div>
                    <div className="max-w-md lg:pb-1">
                        <p className="text-base leading-7 text-text-secondary sm:text-lg sm:leading-8">Manage your finances, track your health, advance your career, and build better habits — all from one personal workspace.</p>
                        <div className="mt-6 flex flex-wrap items-center gap-3">
                            <Link href="/signup" className={primary}>Get Started <ArrowRight className="size-4" aria-hidden="true" /></Link>
                            <a href="#overview" className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-sm font-medium transition-colors hover:bg-surface-hover ${focus}`}>Explore LifeOS <ArrowDown className="size-4" aria-hidden="true" /></a>
                        </div>
                    </div>
                </div>
                <section id="overview" aria-labelledby="showcase-title" className={`${styles.previewEntrance} scroll-mt-24 pt-10 sm:pt-12`}>
                    <h2 id="showcase-title" className="sr-only">A shared view of your day</h2>
                    <DashboardPreview />
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1 pt-4 text-xs text-text-secondary">
                        <p>Five areas of life. One clear overview.</p>
                        <p className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-primary" aria-hidden="true" /> Illustrative workspace · Sample data</p>
                    </div>
                </section>
            </section>

            <section id="features" aria-labelledby="features-title" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-18 sm:px-6 sm:py-24 lg:px-8">
                <div className="mb-8 flex flex-wrap items-end justify-between gap-4 sm:mb-10">
                    <div><p className="mb-3 text-xs font-semibold tracking-widest text-primary uppercase">Room for every part of life</p>
                        <h2 id="features-title" className="max-w-xl text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">Keep the important things<br className="hidden sm:block" /> in a good place.</h2></div>
                    <p className="max-w-xs text-sm leading-6 text-text-secondary">Dedicated spaces to organise the details.<br className="hidden sm:block" /> One overview to bring them together.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
                    {features.map(({ name, Icon, tone, headline, text }, index) => <article key={name} className={`${styles.feature} min-w-0 rounded-2xl border border-border bg-surface p-5 sm:p-6 ${index > 2 ? "lg:col-span-3" : "lg:col-span-2"} ${index === 4 ? "sm:col-span-2 lg:col-span-3" : ""}`}>
                        <div className="mb-6 flex items-center gap-3"><span className={`grid size-10 place-items-center rounded-xl ${tone}`}><Icon className="size-5" aria-hidden="true" /></span><h3 className="text-sm font-semibold">{name}</h3></div>
                        <p className="text-lg leading-snug font-semibold tracking-tight">{headline}</p>
                        <p className="mt-3 text-sm leading-6 text-text-secondary">{text}</p>
                    </article>)}
                </div>
            </section>

            <section id="why-lifeos" aria-labelledby="connected-title" className="scroll-mt-24 border-y border-border-subtle bg-surface-subtle/60">
                <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-18 lg:grid-cols-2 lg:gap-20 lg:px-8">
                    <div><p className="mb-3 text-xs font-semibold tracking-widest text-primary uppercase">The bigger picture, together</p>
                        <h2 id="connected-title" className="max-w-md text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">Less jumping between things.<br />More clarity about your day.</h2>
                        <p className="mt-5 max-w-md text-sm leading-7 text-text-secondary">Life rarely fits into one category. LifeOS keeps each area organised while giving you a shared view of what’s happening and what matters next.</p>
                        <ul className="mt-6 space-y-4 text-sm text-text-secondary">
                            {["Keep today’s habits and active goals in view.", "Review financial and health trends at a glance.", "Catch up with recent activity across your workspace."].map(text => <li key={text} className="flex items-start gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /><span>{text}</span></li>)}
                        </ul>
                    </div>
                    <div className="min-w-0 rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-7">
                        <div className="mb-6 flex items-center justify-between gap-2"><div><p className="text-xs text-text-secondary">A little progress, every day</p><h3 className="mt-1 text-xl font-semibold tracking-tight">Your day, in focus.</h3></div><span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-subtle text-primary"><CheckCheck className="size-5" aria-hidden="true" /></span></div>
                        <div className="space-y-5">
                            <div className="flex items-start gap-3"><span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-success-subtle text-success"><CircleCheck className="size-4" aria-hidden="true" /></span><div><p className="text-sm font-medium">Read for 20 minutes</p><p className="mt-1 text-xs text-text-secondary">Habit completed · A step in your daily routine</p></div></div>
                            <div className="flex items-start gap-3"><span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-info-subtle text-info-foreground"><Flag className="size-4" aria-hidden="true" /></span><div className="min-w-0 flex-1"><p className="text-sm font-medium">Build a walking routine</p><p className="mt-1 text-xs text-text-secondary">12.5 of 20 km · Measurable goal</p><div className="mt-2 h-1.5 rounded-full bg-border-subtle" aria-hidden="true"><div className="h-full w-[62.5%] rounded-full bg-primary" /></div></div></div>
                            <div className="flex items-start gap-3"><span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-warning-subtle text-warning-foreground"><BriefcaseBusiness className="size-4" aria-hidden="true" /></span><div><p className="text-sm font-medium">An opportunity worth tracking</p><p className="mt-1 text-xs text-text-secondary">Application updated · Interview</p></div></div>
                        </div>
                        <p className="mt-6 border-t border-border-subtle pt-4 text-[11px] text-text-muted">A sample day in LifeOS.</p>
                    </div>
                </div>
            </section>

            <section aria-labelledby="start-title" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-22 lg:px-8">
                <div className={`${styles.closing} relative rounded-3xl border border-border px-5 py-12 text-center sm:px-12 sm:py-16`}>
                    <span className="mx-auto mb-5 grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground"><BarChart3 className="size-5" aria-hidden="true" /></span>
                    <h2 id="start-title" className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">Make space for what matters.</h2>
                    <p className="mx-auto mt-4 max-w-lg text-sm leading-7 text-text-secondary sm:text-base">Bring your priorities into view, then take your next step.<br className="hidden sm:block" /> Your personal workspace starts here.</p>
                    <Link href="/signup" className={`${primary} mt-7`}>Get Started <ArrowRight className="size-4" aria-hidden="true" /></Link>
                </div>
            </section>
        </main>

        <footer className="border-t border-border-subtle">
            <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-8 px-4 py-9 sm:px-6 lg:px-8">
                <div><Brand /><p className="mt-3 max-w-xs text-xs leading-6 text-text-secondary">A personal workspace for your finances, health, career, goals, and habits.</p><p className="mt-3 text-xs text-text-muted">© {new Date().getFullYear()} LifeOS</p></div>
                <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-text-secondary">
                    {[["Overview", "#overview"], ["Features", "#features"], ["Why LifeOS", "#why-lifeos"], ["Sign In", "/login"], ["Get Started", "/signup"]].map(([label, href]) => <Link key={href} href={href} className={`inline-flex min-h-11 items-center rounded-sm hover:text-primary ${focus}`}>{label}</Link>)}
                </nav>
            </div>
        </footer>
    </div>;
}
