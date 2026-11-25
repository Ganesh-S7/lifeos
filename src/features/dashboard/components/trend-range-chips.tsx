"use client";

import { Button } from "@/components/ui";
import { financeTrendRanges, type FinanceTrendRange } from "../types/finance-trend";

export function TrendRangeChips({ label, value, onChange }: {
    label: string; value: FinanceTrendRange; onChange: (value: FinanceTrendRange) => void;
}) {
    return <div role="group" aria-label={label} className="flex flex-wrap justify-center gap-2">
        {financeTrendRanges.map((range) => <Button key={range} size="sm"
            variant={value === range ? "primary" : "outline"} aria-pressed={value === range}
            className="h-11 min-w-16 rounded-full px-4 text-xs sm:h-11" onClick={() => onChange(range)}>
            {range}
        </Button>)}
    </div>;
}
