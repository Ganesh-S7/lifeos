"use client";

import { useId } from "react";
import Select from "./select/select";
import { trendRanges, type TrendRange } from "@/lib/utils/trend-range";

/** Shared Health Trends interaction, labels and styling. */
export function TrendRangeSelect({ value, onChange, maxDays = 90, triggerClassName }: {
    value: TrendRange;
    onChange: (value: TrendRange) => void;
    maxDays?: TrendRange;
    triggerClassName?: string;
}) {
    const id = useId();
    const ranges = trendRanges.filter((range) => range.value <= maxDays);
    return <Select id={id} label="Trend range" options={ranges.map(({ label, value }) => ({ label, value: String(value) }))}
        value={String(value)} triggerClassName={triggerClassName} onChange={(value) => {
            const range = ranges.find((range) => String(range.value) === value);
            if (range) onChange(range.value);
        }} />;
}
