"use client";

import { useGoalsHabitsMutation, useGoalsHabitsResource } from "./use-resource";

export const useGoalResource = <T>(path: string, refreshKey?: number) => useGoalsHabitsResource<T>("goals", path, refreshKey);
export const useGoalMutation = useGoalsHabitsMutation;
