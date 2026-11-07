export const goalsPath = "/goals-habits/goals";
export const goalsApi = "/api" + goalsPath;
export const goalPath = (id: string) => goalsPath + "/" + encodeURIComponent(id);
export const goalApi = (id: string) => "/api" + goalPath(id);

export class GoalRequestError extends Error {
    readonly status: number;
    readonly code: string | undefined;

    constructor(status: number, code: string | undefined, message: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

export async function requestGoal<T>(url: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(url, { ...init, cache: "no-store", credentials: "same-origin" });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
        throw new GoalRequestError(response.status, typeof body?.error === "string" ? body.error : undefined,
            response.status < 500 && typeof body?.message === "string" ? body.message : "Unable to load or save goals. Try again.");
    }
    return body;
}

export function writeGoal<T>(url: string, method: "POST" | "PATCH" | "PUT" | "DELETE", data: unknown, signal: AbortSignal) {
    return requestGoal<T>(url, { method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
}
