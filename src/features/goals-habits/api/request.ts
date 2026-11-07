export class GoalsHabitsRequestError extends Error {
    readonly status: number;
    readonly code: string | undefined;

    constructor(status: number, code: string | undefined, message: string) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

export async function requestGoalsHabits<T>(resource: "goals" | "habits", url: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(url, { ...init, cache: "no-store", credentials: "same-origin" });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
        throw new GoalsHabitsRequestError(response.status, typeof body?.error === "string" ? body.error : undefined,
            response.status < 500 && typeof body?.message === "string" ? body.message : "Unable to load or save " + resource + ". Try again.");
    }
    return body;
}

export function writeGoalsHabits<T>(resource: "goals" | "habits", url: string, method: "POST" | "PATCH" | "PUT" | "DELETE", data: unknown, signal: AbortSignal) {
    return requestGoalsHabits<T>(resource, url, { method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
}
