import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { formatCurrency } from "@/lib/utils/currency";
import type { Comparison } from "../../utils/finance-comparisons";

interface FinanceComparisonProps {
  comparison: Comparison;
  period: "since last month" | "vs previous period";
  unit?: "currency" | "points";
  recordedValue?: boolean;
  compact?: boolean;
}

export function FinanceComparison({
  comparison,
  period,
  unit = "currency",
  recordedValue = false,
  compact = false,
}: FinanceComparisonProps) {
  if (!comparison.available) {
    return <p className="text-xs text-text-muted">{comparison.reason}</p>;
  }

  if (comparison.direction === "unchanged") {
    return <p className="text-xs text-text-muted">No change{compact ? <span className="sr-only"> {period}</span> : ` ${period}`}</p>;
  }

  const toneClass =
    comparison.tone === "positive"
      ? "text-success-foreground"
      : comparison.tone === "negative"
        ? "text-danger"
        : "text-text-muted";
  const amount =
    unit === "points"
      ? `${comparison.absoluteChange.toFixed(1)} percentage points`
      : formatCurrency(comparison.absoluteChange);
  const percentage =
    unit === "currency" && comparison.percentage !== null
      ? ` (${comparison.percentage.toFixed(1)}%)`
      : "";
  const periodText = recordedValue ? `in recorded value ${period}` : period;
  const DirectionIcon =
    comparison.direction === "up" ? ArrowUpRight : ArrowDownRight;

  return (
    <p className={cn("flex items-start gap-1.5 text-xs leading-5", toneClass)}>
      <span className="sr-only">
        {comparison.tone === "positive"
          ? "Favourable change. "
          : comparison.tone === "negative"
            ? "Unfavourable change. "
            : "Change. "}
      </span>
      <DirectionIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span className={compact ? "flex min-w-0 flex-wrap gap-x-1" : undefined}>
        <span className="sr-only">
          {comparison.direction === "up" ? "Increased by " : "Decreased by "}
        </span>
        <span className={compact ? "whitespace-nowrap" : undefined}>{amount}</span>
        {percentage && <span className={compact ? "whitespace-nowrap" : undefined}>{percentage}</span>}
        {compact ? <span className="sr-only"> {periodText}</span> : ` ${periodText}`}
      </span>
    </p>
  );
}
