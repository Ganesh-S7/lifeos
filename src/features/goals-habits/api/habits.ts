import { writeGoalsHabits } from "./request";

export const habitsPath = "/goals-habits/habits";
export const habitsApi = "/api" + habitsPath;
export const habitPath = (id: string) => habitsPath + "/" + encodeURIComponent(id);
export const habitApi = (id: string) => "/api" + habitPath(id);
export const habitViewerTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function habitApiQuery(path: string, query: Record<string, string> = {}) {
    return path + "?" + new URLSearchParams({ ...query, timeZone: habitViewerTimeZone() });
}

export function writeHabit<T>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body: unknown, signal: AbortSignal) {
    return writeGoalsHabits<T>("habits", habitApiQuery(path), method, body, signal);
}

export function writeHabitCompletion(id: string, date: string, complete: boolean, confirmBackdate: boolean, signal: AbortSignal) {
    return writeGoalsHabits<{ date: string; completed: boolean; version: number }>("habits",
        habitApi(id) + "/completions/" + encodeURIComponent(date), complete ? "PUT" : "DELETE",
        { timeZone: habitViewerTimeZone(), confirmBackdate }, signal);
}
