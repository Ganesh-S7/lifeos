import { careerApplicationsApi, requestCareer } from "./career-api";
import type { CareerFollowUpClear, CareerFollowUpSave } from "../schemas/follow-up-schema";
import type { CareerFollowUpDto } from "../server/follow-up-service";

export const careerFollowUpsPath = "/career/follow-ups";
export const careerFollowUpsApi = "/api/career/follow-ups";
export function saveFollowUp(id: string, input: CareerFollowUpSave | CareerFollowUpClear, signal: AbortSignal) {
    return requestCareer<{ application: CareerFollowUpDto }>(`${careerApplicationsApi}/${encodeURIComponent(id)}/follow-up`, {
        method: "nextFollowUpOn" in input ? "PUT" : "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input), signal,
    });
}
