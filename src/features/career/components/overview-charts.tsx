"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui";
import { TrendRangeSelect } from "@/components/ui/trend-range-select";
import type { TrendRange } from "@/lib/utils/trend-range";
import { formatDateDisplay } from "@/lib/utils/date";
import type { CareerOverview } from "../server/overview-service";
import { ApplicationStatus, applicationStatusOptions } from "./application-status";

const tooltipStyle = { background: "var(--surface-elevated)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text-primary)" };
const colors = {
    INTERESTED: "var(--text-muted)", APPLIED: "var(--brand)", SCREENING: "var(--info)", INTERVIEW: "var(--info-foreground)",
    OFFER: "var(--warning)", ACCEPTED: "var(--success)", REJECTED: "var(--danger)", WITHDRAWN: "var(--chart-category-3)", NO_RESPONSE: "var(--text-secondary)",
};
const statusPath = (status: string) => `/career/applications?status=${status}`;

export function ApplicationActivity({ trend, days, onRangeChange }: {
    trend: CareerOverview["trend"];
    days: TrendRange;
    onRangeChange: (days: TrendRange) => void;
}) {
    const data = trend.slice(-days);
    const total = data.reduce((sum, day) => sum + day.count, 0);
    return <Card className="flex h-full min-w-0 flex-col p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div><h2 className="text-sm font-semibold">Application activity</h2>
                <p className="mt-1 text-xs text-text-secondary">Daily submissions by applied date, including today.</p></div>
            <div className="w-full sm:w-44 sm:shrink-0"><TrendRangeSelect value={days} onChange={onRangeChange} maxDays={60} triggerClassName="h-11 sm:h-11" /></div>
        </div>
        <figure className="mt-4 flex min-w-0 flex-1 flex-col" aria-label="Daily application submissions">
            <div className="min-h-56 min-w-0 flex-1 overflow-hidden sm:min-h-64" data-testid="career-activity-chart">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={data} margin={{ top: 10, right: 8, left: -12, bottom: 0 }} accessibilityLayer>
                        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                        <XAxis dataKey="date" tickFormatter={(date: string) => date.slice(5).split("-").reverse().join("/")}
                            tick={{ fill: "var(--text-secondary)", fontSize: 11 }} minTickGap={24} tickLine={false} axisLine={false} />
                        <YAxis allowDecimals={false} domain={[0, (max: number) => Math.max(1, max)]} width={36}
                            tick={{ fill: "var(--text-secondary)", fontSize: 11 }} tickLine={false} axisLine={false} />
                        <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: "var(--text-secondary)" }}
                            labelFormatter={(date) => formatDateDisplay(String(date))}
                            formatter={(value) => [String(value ?? 0), "Applications"]} cursor={{ fill: "var(--surface-hover)" }} />
                        <Bar dataKey="count" fill="var(--brand)" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                    </BarChart>
                </ResponsiveContainer>
            </div>
            <figcaption className="mt-2 text-xs text-text-secondary" aria-live="polite">
                {total ? `${total} application${total === 1 ? "" : "s"} submitted in the last ${days} days.` : `No applications submitted in the last ${days} days.`}
                {data.length > 0 && <span className="mt-1 block">{formatDateDisplay(data[0].date)} – {formatDateDisplay(data[data.length - 1].date)}</span>}
            </figcaption>
            <div className="sr-only"><table><caption>Daily application counts for the last {days} days</caption>
                <thead><tr><th scope="col">Applied date</th><th scope="col">Applications</th></tr></thead>
                <tbody>{data.map((day) => <tr key={day.date}><th scope="row">{day.date}</th><td>{day.count}</td></tr>)}</tbody>
            </table></div>
        </figure>
    </Card>;
}

export function ApplicationDistribution({ statusCounts, total }: { statusCounts: CareerOverview["statusCounts"]; total: number }) {
    const router = useRouter();
    const data = applicationStatusOptions.map((option) => ({ ...option, count: statusCounts[option.value], fill: colors[option.value] }));
    return <Card className="flex h-full min-w-0 flex-col p-4 sm:p-5">
        <h2 className="text-sm font-semibold">Application statuses</h2>
        <p className="mt-1 text-xs text-text-secondary">Your current distribution. Select a status to explore.</p>
        <div className="mt-4 grid min-w-0 flex-1 content-center items-center gap-4">
            <div className="relative mx-auto h-48 w-48 overflow-hidden" data-testid="career-status-chart">
                {total ? <ResponsiveContainer width="100%" height="100%">
                    <PieChart accessibilityLayer>
                        <Pie data={data} dataKey="count" nameKey="label" innerRadius={62} outerRadius={88} paddingAngle={1}
                            stroke="var(--surface)" isAnimationActive={false} onClick={(_, index) => router.push(statusPath(data[index].value))}
                            className="cursor-pointer">
                            {data.map((row) => <Cell key={row.value} fill={row.fill} />)}
                        </Pie>
                        <Tooltip contentStyle={tooltipStyle} formatter={(value) => [String(value ?? 0), "Applications"]} />
                    </PieChart>
                </ResponsiveContainer> : <div className="absolute inset-2 rounded-full border-[26px] border-border" />}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
                    <span className="text-3xl font-semibold tabular-nums">{total}</span><span className="text-xs text-text-secondary">tracked</span>
                </div>
            </div>
            <ul aria-label="Application status distribution" className="grid min-w-0 grid-cols-2 gap-x-2 xl:grid-cols-3">
                {data.map(({ value, label, count, fill }) => <li key={value} className="min-w-0">
                    <Link href={statusPath(value)} aria-label={`${label}: ${count} applications`}
                        className="flex min-h-11 min-w-0 items-center justify-between gap-1 rounded-md px-1 text-xs hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-primary">
                        <span className="flex min-w-0 items-center gap-1.5"><span className="size-2 shrink-0 rounded-full" style={{ background: fill }} aria-hidden />
                            <ApplicationStatus status={value} /></span><span className="shrink-0 tabular-nums">{count}</span>
                    </Link>
                </li>)}
            </ul>
        </div>
    </Card>;
}
