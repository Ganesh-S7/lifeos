"use client";

import { useState } from "react";
import { Button, Select } from "@/components/ui";
import { goalsApi } from "../api/goals";
import { useGoalResource } from "../hooks/use-goals";
import type { GoalList } from "../server/goal-service";
import type { HabitDetail } from "../server/habit-service";

type LinkedGoal = NonNullable<HabitDetail["linkedGoal"]>;
const pageSize = 20;

export function HabitGoalPicker({ id, value, onChange, disabled }: {
    id: string; value: LinkedGoal | null; onChange: (goal: LinkedGoal | null) => void; disabled: boolean;
}) {
    const [offset, setOffset] = useState(0);
    const resource = useGoalResource<GoalList>(goalsApi + "?" + new URLSearchParams({
        view: "ALL", sort: "title-asc", limit: String(pageSize), offset: String(offset),
    }));
    const goals = resource.data?.goals ?? [];
    const options = [{ value: "NONE", label: "No linked goal" }, ...goals.map((goal) => ({ value: goal.id, label: goal.title }))];
    if (value && !goals.some((goal) => goal.id === value.id)) options.push({ value: value.id, label: value.title });

    return <div className="min-w-0 space-y-1">
        <Select id={id} label="Linked goal" value={value?.id ?? "NONE"} options={options} disabled={disabled}
            onChange={(next) => {
                if (next === "NONE") onChange(null);
                else {
                    const selected = goals.find((goal) => goal.id === next);
                    if (selected) onChange({ id: selected.id, title: selected.title });
                }
            }} />
        {resource.error ? <div role="status" className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
            Could not load goal choices. <Button className="min-h-11" variant="ghost" onClick={resource.reload}>Retry goals</Button>
        </div> : !resource.data ? <p role="status" className="text-xs text-text-secondary">Loading goal choices…</p> : null}
        {(offset > 0 || resource.data?.hasMore) && <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" variant="ghost" disabled={disabled || offset === 0} onClick={() => setOffset(offset - pageSize)}>Previous goals</Button>
            <Button className="min-h-11" variant="ghost" disabled={disabled || !resource.data?.hasMore || offset + pageSize > 999999} onClick={() => setOffset(offset + pageSize)}>More goals</Button>
        </div>}
    </div>;
}
