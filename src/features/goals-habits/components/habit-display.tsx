import Link from "next/link";
import { Badge, Skeleton } from "@/components/ui";
import { formatDateDisplay } from "@/lib/utils/date";
import type { HabitLifecycleState } from "@/generated/prisma/enums";
import { goalPath } from "../api/goals";
import type { HabitDetail } from "../server/habit-service";
import type { HabitSchedule } from "../utils/domain-types";

export const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const frequencyLabels = { DAILY: "Daily", SELECTED_DAYS: "Selected days", WEEKLY_TARGET: "Weekly target" };
const lifecycleLabels = { ACTIVE: "Active", PAUSED: "Paused", ARCHIVED: "Archived" };
const lifecycleTones = { ACTIVE: "success", PAUSED: "warning", ARCHIVED: "neutral" } as const;

export function habitScheduleLabel(schedule: HabitSchedule) {
    if (schedule.frequencyType === "WEEKLY_TARGET") return schedule.weeklyTarget + " times per week";
    if (schedule.frequencyType === "SELECTED_DAYS") return schedule.selectedWeekdays.map((day) => weekdays[day - 1].slice(0, 3)).join(", ");
    return frequencyLabels.DAILY;
}

export function HabitBadge({ state }: { state?: HabitLifecycleState }) {
    return <Badge variant={state ? lifecycleTones[state] : "neutral"}>{state ? lifecycleLabels[state] : "No effective schedule today"}</Badge>;
}

export function LinkedGoal({ goal }: { goal: HabitDetail["linkedGoal"] }) {
    if (!goal) return <span className="text-text-secondary">Independent habit</span>;
    return <Link className="inline-flex min-h-11 items-center wrap-anywhere text-primary underline" href={goalPath(goal.id)}>{goal.title}</Link>;
}

export function PendingTarget({ pending }: { pending: HabitDetail["pending"] }) {
    if (!pending) return null;
    return <p className="text-sm text-text-secondary">
        {habitScheduleLabel(pending)} starting <time dateTime={pending.effectiveFrom}>{formatDateDisplay(pending.effectiveFrom)}</time>
    </p>;
}

export function HabitsLoading() {
    return <div role="status" className="space-y-3">
        <span className="sr-only">Loading habits…</span>
        <Skeleton className="h-20" /><Skeleton className="h-40" />
    </div>;
}
