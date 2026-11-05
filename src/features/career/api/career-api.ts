import type { CareerApplicationCreate, CareerApplicationUpdate, CareerStatusChange } from "../schemas/career-request-schema";
import type { CareerApplicationDetailDto, CareerApplicationSummaryDto } from "../server/career-dto";

export const careerApplicationsApi = "/api/career/applications";
export const careerApplicationsPath = "/career/applications";
export const careerPipelinePath = "/career/pipeline";
export const careerPipelineApi = "/api/career/pipeline";

export interface CareerPipelinePageResponse {
    applications: CareerApplicationSummaryDto[];
    nextCursor: string | null;
}

export async function loadCareerPipeline(path: string, options: RequestInit): Promise<CareerApplicationSummaryDto[]> {
    const applications: CareerApplicationSummaryDto[] = [];
    let after: string | null = null;
    do {
        options.signal?.throwIfAborted();
        const url: string = after ? `${path}?after=${encodeURIComponent(after)}` : path;
        const page: CareerPipelinePageResponse = await requestCareer(url, options);
        if (page.nextCursor !== null && after !== null && page.nextCursor <= after) {
            throw new Error("The pipeline could not load completely. Refresh and try again.");
        }
        applications.push(...page.applications);
        after = page.nextCursor;
    } while (after !== null);
    return applications;
}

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

export class CareerApiError extends Error {
    readonly status: number;
    readonly code: string | null;
    readonly serverMessage: string | null;

    constructor(status: number, code: string | null, serverMessage: string | null) {
        super(status < 500 && serverMessage !== null ? serverMessage : "Career Tracker is unavailable. Try again.");
        this.name = "CareerApiError";
        this.status = status;
        this.code = code;
        this.serverMessage = serverMessage;
    }
}

export async function requestCareer<T>(path: string, options: RequestInit = {}): Promise<T> {
    const response = await fetch(path, { ...options, cache: "no-store", credentials: "same-origin" });
    if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new CareerApiError(response.status,
            typeof body?.error === "string" ? body.error : null,
            typeof body?.message === "string" ? body.message : null);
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

export function changeApplicationStatus(id: string, input: CareerStatusChange, signal: AbortSignal) {
    return write<{ application: CareerApplicationSummaryDto }>(
        `${careerApplicationsApi}/${encodeURIComponent(id)}/status`, "PUT", input, signal,
    );
}
