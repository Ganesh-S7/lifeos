import type { GoalTrackingType } from "../../../generated/prisma/enums";
import { decimalMinorUnits, progressRatio } from "./decimal";

export function goalProgress(goal: { trackingType: GoalTrackingType; currentValue?: string | null; targetValue?: string | null },
    milestones = { completed: 0, total: 0 }): { percentage: string | null; visualPercent: number | null } {
    if (goal.trackingType === "OUTCOME") return { percentage: null, visualPercent: null };
    if (goal.trackingType === "MEASURABLE") {
        if (!goal.targetValue) throw new Error("Measurable goals require a positive target.");
        return progressRatio(decimalMinorUnits(goal.currentValue ?? "0"), decimalMinorUnits(goal.targetValue));
    }
    const { completed, total } = milestones;
    if (![completed, total].every(Number.isSafeInteger) || completed < 0 || total < completed) throw new Error("Invalid milestone counts.");
    return total === 0 ? { percentage: null, visualPercent: null } : progressRatio(BigInt(completed), BigInt(total));
}
