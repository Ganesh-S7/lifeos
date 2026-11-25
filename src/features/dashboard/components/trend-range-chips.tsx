"use client";

import { Button } from "@/components/ui";
import { financeTrendRanges, type FinanceTrendRange } from "../types/finance-trend";

export function TrendRangeChips({ label, value, onChange }: {
    label: string; value: FinanceTrendRange; onChange: (value: FinanceTrendRange) => void;
}) {
    return <div role="group" aria-label={label} className="mx-auto grid max-w-72 grid-cols-3 gap-2 min-[390px]:grid-cols-6">
        {financeTrendRanges.map((range) => <Button key={range} size="sm"
            variant={value === range ? "primary" : "outline"} aria-pressed={value === range}
            className="rounded-full px-2 h-6! sm:h-6" onClick={() => onChange(range)}>
            {range}
        </Button>)}
    </div>;
}
