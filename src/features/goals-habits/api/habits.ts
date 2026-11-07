import { writeGoalsHabits } from "./request";

export const habitsPath = "/goals-habits/habits";
export const habitsApi = "/api" + habitsPath;
export const habitPath = (id: string) => habitsPath + "/" + encodeURIComponent(id);
export const habitApi = (id: string) => "/api" + habitPath(id);

export function habitApiQuery(path: string, query: Record<string, string> = {}) {
    return path + "?" + new URLSearchParams({ ...query, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
}

export function writeHabit<T>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body: unknown, signal: AbortSignal) {
    return writeGoalsHabits<T>("habits", habitApiQuery(path), method, body, signal);
}
