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

const tooltipStyle = { background: "var(--surface-elevated)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text-primary)" };
const colors: Record<GoalStatus, string> = {
    NOT_STARTED: "var(--text-muted)", IN_PROGRESS: "var(--brand)", PAUSED: "var(--warning)",
    COMPLETED: "var(--success)", CANCELLED: "var(--text-secondary)",
};
const statusPath = (status: GoalStatus) => goalsPath + "?view=ALL&status=" + status;

export function HabitActivityTrend({ activity, days }: { activity: GoalsHabitsOverview["activity"]; days: number }) {
    const total = activity.reduce((sum, day) => sum + day.count, 0);
    return <figure className="mt-4 min-w-0" aria-label="Daily habit completions">
        <div className="h-56 min-w-0 sm:h-64">
            {total > 0 ? <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={activity} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={(date: string) => date.slice(5).split("-").reverse().join("/")}
                        tick={{ fill: "var(--text-secondary)", fontSize: 11 }} minTickGap={24} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} width={34} tick={{ fill: "var(--text-secondary)", fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: "var(--text-secondary)" }}
                        labelFormatter={(date) => formatDateDisplay(String(date))}
                        formatter={(value) => [String(value ?? 0), "Completions"]} cursor={{ fill: "var(--surface-hover)" }} />
                    <Bar dataKey="count" fill="var(--brand)" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                </BarChart>
            </ResponsiveContainer> : <div className="flex h-full items-center justify-center rounded-md border border-dashed border-border p-4 text-center text-sm text-text-secondary">
                No habit completions in this range.
            </div>}
        </div>
        <figcaption className="mt-3 text-xs text-text-secondary" aria-live="polite">
            {total} {total === 1 ? "completion" : "completions"} in the last {days} days
            <span className="mt-1 block">{formatDateDisplay(activity[0].date)} – {formatDateDisplay(activity[activity.length - 1].date)}</span>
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
    return <Card className="flex min-w-0 flex-col p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Goal status distribution</h2>
        <p className="mt-1 text-xs text-text-secondary">Select a status to see its goals.</p>
        <div className="relative mx-auto my-3 h-44 w-44 max-w-full">
            {total > 0 ? <ResponsiveContainer width="100%" height="100%">
                <PieChart accessibilityLayer>
                    <Pie data={segments} dataKey="count" nameKey="label" innerRadius="67%" outerRadius="95%" paddingAngle={2}
                        stroke="var(--surface)" isAnimationActive={false} className="cursor-pointer"
                        onClick={(_, index) => router.push(statusPath(segments[index].status))} />
                    <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: "var(--text-primary)" }}
                        formatter={(value) => [String(value ?? 0), "Goals"]} />
                </PieChart>
            </ResponsiveContainer> : <div className="absolute inset-2 rounded-full border-[24px] border-border" />}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold tabular-nums">{total}</span><span className="text-xs text-text-secondary">total goals</span>
            </div>
        </div>
        <ul aria-label="Goal status counts" className="mt-auto grid min-w-0 grid-cols-2 gap-x-3">
            {statuses.map(({ status, label, count, fill }) => <li key={status} className="min-w-0">
                <Link href={statusPath(status)} aria-label={`${label}, ${count} ${count === 1 ? "goal" : "goals"}`}
                    className="flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-md px-1 text-xs hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-primary">
                    <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: fill }} />{label}</span>
                    <span className="shrink-0 tabular-nums">{count}</span>
                </Link>
            </li>)}
        </ul>
    </Card>;
}
