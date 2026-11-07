"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import type { GoalStatus } from "@/generated/prisma/enums";
import { goalsPath } from "../api/goals";
import type { GoalsHabitsOverview } from "../server/overview-service";
import { statusLabels } from "./goal-display";

const tooltipStyle = {
    background: "var(--surface-elevated)", border: "1px solid var(--border)", borderRadius: 12,
    color: "var(--text-primary)", padding: "8px 10px", fontSize: 12,
};
const tooltipItemStyle = { color: "var(--text-primary)", padding: 0 };
const colors: Record<GoalStatus, string> = {
    NOT_STARTED: "var(--text-muted)", IN_PROGRESS: "var(--brand)", PAUSED: "var(--warning)",
    COMPLETED: "var(--success)", CANCELLED: "var(--danger)",
};
const statusPath = (status: GoalStatus) => goalsPath + "?view=ALL&status=" + status;

export function HabitActivityTrend({ activity, days }: { activity: GoalsHabitsOverview["activity"]; days: number }) {
    const total = activity.reduce((sum, day) => sum + day.count, 0);
    return <figure className="mt-4 flex min-w-0 flex-1 flex-col" aria-label="Daily habit completions">
        {total > 0 ? <div className="h-44 min-w-0 sm:h-48">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={activity} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
                        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                        <XAxis dataKey="date" tickFormatter={(date: string) => date.slice(5).split("-").reverse().join("/")}
                            tick={{ fill: "var(--text-secondary)", fontSize: 11 }} minTickGap={24} tickMargin={6} tickLine={false} axisLine={false} />
                        <YAxis allowDecimals={false} domain={[0, "dataMax"]} tickCount={4} width={28}
                            tick={{ fill: "var(--text-secondary)", fontSize: 11 }} tickLine={false} axisLine={false} />
                        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipItemStyle} labelStyle={{ color: "var(--text-secondary)", marginBottom: 3 }}
                            labelFormatter={(date) => formatDateDisplay(String(date))}
                            formatter={(value) => [String(value ?? 0), "Completions"]} cursor={{ fill: "var(--surface-hover)" }} />
                        <Bar dataKey="count" fill="var(--brand)" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                    </BarChart>
                </ResponsiveContainer>
            </div> : <div className="flex min-h-24 flex-1 items-center justify-center rounded-xl bg-surface-subtle/50 p-4 text-center text-sm text-text-secondary">
                No habit completions in this range.
            </div>}
        <figcaption className="mt-auto flex flex-wrap justify-between gap-x-2 gap-y-1 pt-3 text-xs text-text-secondary" aria-live="polite">
            <span className="font-medium text-text-primary">{total} {total === 1 ? "completion" : "completions"} in the last {days} days</span>
            <span>{formatDateDisplay(activity[0].date)} – {formatDateDisplay(activity[activity.length - 1].date)}</span>
        </figcaption>
        <div className="sr-only">
            <table>
                <caption>Daily completion counts for the last {days} days</caption>
                <thead><tr><th scope="col">Date</th><th scope="col">Completions</th></tr></thead>
                <tbody>{activity.map(({ date, count }) => <tr key={date}><th scope="row">{date}</th><td>{count}</td></tr>)}</tbody>
            </table>
        </div>
    </figure>;
}

export function GoalStatusDistribution({ counts, total }: { counts: GoalsHabitsOverview["statusCounts"]; total: number }) {
    const router = useRouter();
    const statuses = (Object.keys(statusLabels) as GoalStatus[]).map((status) => ({
        status, label: statusLabels[status], count: counts[status], fill: colors[status],
    }));
    const segments = statuses.filter(({ count }) => count > 0);
    return <Card className="flex min-w-0 flex-col rounded-2xl border-border-subtle bg-surface-elevated p-4 shadow-none sm:p-5">
        <div><h3 className="text-sm font-semibold">Goal status distribution</h3>
            <p className="mt-1 text-xs text-text-secondary">Select a status to see its goals.</p></div>
        <div className="mt-3 grid min-w-0 flex-1 items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(8rem,1fr)_minmax(0,1fr)]">
            <div className={`relative mx-auto aspect-square w-full ${total ? "max-w-40" : "max-w-28"}`}>
                {total > 0 ? <ResponsiveContainer width="100%" height="100%">
                    <PieChart accessibilityLayer>
                        <Pie data={segments} dataKey="count" nameKey="label" innerRadius="67%" outerRadius="95%" paddingAngle={2}
                            stroke="var(--surface-elevated)" isAnimationActive={false} className="cursor-pointer"
                            onClick={(_, index) => router.push(statusPath(segments[index].status))} />
                        <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipItemStyle}
                            formatter={(value) => [String(value ?? 0), "Goals"]} />
                    </PieChart>
                </ResponsiveContainer> : <div className="absolute inset-2 rounded-full border-[12px] border-border" />}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-semibold tabular-nums">{total}</span><span className="text-xs text-text-secondary">total goals</span>
                </div>
            </div>
            <ul aria-label="Goal status counts" className="grid min-w-0 grid-cols-2 gap-x-2 sm:grid-cols-1">
                {statuses.map(({ status, label, count, fill }) => <li key={status} className="min-w-0">
                    <Link href={statusPath(status)} aria-label={`${label}, ${count} ${count === 1 ? "goal" : "goals"}`}
                        className="flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg px-2 text-xs hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-primary">
                        <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: fill }} />{label}</span>
                        <span className="shrink-0 font-semibold tabular-nums">{count}</span>
                    </Link>
                </li>)}
            </ul>
        </div>
    </Card>;
}
