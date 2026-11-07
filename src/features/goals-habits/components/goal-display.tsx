import Link from "next/link";
import { Badge } from "@/components/ui";
import type { GoalStatus } from "@/generated/prisma/enums";
import { formatDateDisplay } from "@/lib/utils/date";
import { goalPath } from "../api/goals";
import type { GoalList } from "../server/goal-service";
import type { goalProgress } from "../utils/goal-progress";

export const trackingLabels = { OUTCOME: "Outcome-based", MEASURABLE: "Measurable", MILESTONE: "Milestone-based" };
export const categoryOptions = [
    { value: "CAREER", label: "Career" }, { value: "FINANCE", label: "Finance" }, { value: "HEALTH", label: "Health" },
    { value: "HOME", label: "Home" }, { value: "LEARNING", label: "Learning" }, { value: "PERSONAL", label: "Personal" },
    { value: "OTHER", label: "Other" },
] as const;
export const categoryLabel = (category: string | null) => categoryOptions.find(({ value }) => value === category)?.label;
export const statusLabels = { NOT_STARTED: "Not started", IN_PROGRESS: "In progress", PAUSED: "Paused", COMPLETED: "Completed", CANCELLED: "Cancelled" };
const statusTones = { NOT_STARTED: "neutral", IN_PROGRESS: "brand", PAUSED: "warning", COMPLETED: "success", CANCELLED: "neutral" } as const;
export const isClosed = (status: GoalStatus) => status === "COMPLETED" || status === "CANCELLED";

export function GoalBadge({ status }: { status: GoalStatus }) {
    return <Badge variant={statusTones[status]}>{statusLabels[status]}</Badge>;
}

export function GoalProgress({ progress, prominent = false }: { progress: ReturnType<typeof goalProgress>; prominent?: boolean }) {
    if (progress.visualPercent === null) return null;
    return <div className="min-w-0 space-y-2">
        <p className="break-all text-sm font-medium">{progress.percentage}% complete</p>
        <progress aria-label="Goal progress" className={prominent
            ? "block h-3 w-full appearance-none overflow-hidden rounded-full bg-surface-subtle accent-primary [&::-webkit-progress-bar]:bg-surface-hover [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-primary"
            : "block h-2 w-full accent-primary"} value={progress.visualPercent} max={100} />
    </div>;
}

export function GoalListItem({ goal }: { goal: GoalList["goals"][number] }) {
    return <li>
        <Link href={goalPath(goal.id)} className="grid min-w-0 gap-3 rounded-md p-4 hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-primary sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)] sm:items-center">
            <div className="min-w-0 space-y-1">
                <p className="wrap-break-word font-semibold">{goal.title}</p>
                <p className="text-xs text-text-secondary">{[trackingLabels[goal.trackingType], categoryLabel(goal.category)].filter(Boolean).join(" · ")}</p>
                <div className="flex flex-wrap items-center gap-2">
                    <GoalBadge status={goal.status} />
                    {goal.targetDate && <span className="text-xs text-text-secondary">Target <time dateTime={goal.targetDate}>{formatDateDisplay(goal.targetDate)}</time></span>}
                </div>
            </div>
            <GoalProgress progress={goal.progress} />
        </Link>
    </li>;
}
