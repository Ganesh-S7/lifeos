import type { CareerApplicationCreate, CareerApplicationUpdate } from "../schemas/career-request-schema";
import type { CareerApplicationDetailDto, CareerApplicationSummaryDto } from "../server/career-dto";

export const careerApplicationsApi = "/api/career/applications";
export const careerApplicationsPath = "/career/applications";

export function careerApplicationPath(id: string) {
    return `${careerApplicationsPath}/${encodeURIComponent(id)}`;
}

export interface CareerApplicationListResponse {
    applications: CareerApplicationSummaryDto[];
    hasMore: boolean;
}

export interface CareerApplicationResponse {
    application: CareerApplicationDetailDto;
}

export async function requestCareer<T>(path: string, options: RequestInit = {}): Promise<T> {
    const response = await fetch(path, { ...options, cache: "no-store", credentials: "same-origin" });
    if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(response.status < 500 && typeof body?.message === "string"
            ? body.message : "Career Tracker is unavailable. Try again.");
    }
    return response.json();
}

function write<T>(path: string, method: "POST" | "PUT", body: object, signal: AbortSignal) {
    return requestCareer<T>(path, {
        method, signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
}

export function createApplication(input: CareerApplicationCreate, signal: AbortSignal) {
    return write<CareerApplicationResponse>(careerApplicationsApi, "POST", input, signal);
}

export function updateApplication(id: string, input: CareerApplicationUpdate, signal: AbortSignal) {
    return write<CareerApplicationResponse>(`${careerApplicationsApi}/${encodeURIComponent(id)}`, "PUT", input, signal);
}

export function archiveApplication(id: string, archived: boolean, signal: AbortSignal) {
    return write<{ success: true }>(`${careerApplicationsApi}/${encodeURIComponent(id)}/archive`, "PUT", { archived }, signal);
}
