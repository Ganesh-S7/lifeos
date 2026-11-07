import { Badge } from "@/components/ui";
import type { GoalStatus } from "@/generated/prisma/enums";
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
        <progress aria-label="Goal progress"
            className={`block w-full appearance-none overflow-hidden rounded-full bg-surface-subtle accent-primary [&::-webkit-progress-bar]:bg-surface-hover [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-primary ${prominent ? "h-3" : "h-2"}`}
            value={progress.visualPercent} max={100} />
    </div>;
}
