import { requestGoalsHabits, writeGoalsHabits } from "./request";

export { GoalsHabitsRequestError as GoalRequestError } from "./request";
export const goalsPath = "/goals-habits/goals";
export const goalsApi = "/api" + goalsPath;
export const goalPath = (id: string) => goalsPath + "/" + encodeURIComponent(id);
export const goalApi = (id: string) => "/api" + goalPath(id);

export function requestGoal<T>(url: string, init?: RequestInit) {
    return requestGoalsHabits<T>("goals", url, init);
}

export function writeGoal<T>(url: string, method: "POST" | "PATCH" | "PUT" | "DELETE", data: unknown, signal: AbortSignal) {
    return writeGoalsHabits<T>("goals", url, method, data, signal);
}
