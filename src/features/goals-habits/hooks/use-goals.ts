"use client";

import { useGoalsHabitsMutation, useGoalsHabitsResource } from "./use-resource";

export const useGoalResource = <T>(path: string) => useGoalsHabitsResource<T>("goals", path);
export const useGoalMutation = useGoalsHabitsMutation;
