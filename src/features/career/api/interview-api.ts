import type { CareerInterviewRequest, CareerInterviewUpdate } from "../schemas/interview-schema";
import type { CareerInterviewDto } from "../server/career-dto";
import { careerApplicationsApi, requestCareer } from "./career-api";

export const careerInterviewsPath = "/career/interviews";
export const careerInterviewsApi = "/api/career/interviews";

export function saveInterview(
    applicationId: string,
    input: CareerInterviewRequest | CareerInterviewUpdate,
    signal: AbortSignal,
    id?: string,
) {
    const root = `${careerApplicationsApi}/${encodeURIComponent(applicationId)}/interviews`;
    return requestCareer<{ interview: CareerInterviewDto }>(id ? `${root}/${encodeURIComponent(id)}` : root, {
        method: id ? "PUT" : "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    });
}

export function removeErroneousInterview(applicationId: string, interview: CareerInterviewDto, signal: AbortSignal) {
    return requestCareer<{ success: true }>(
        `${careerApplicationsApi}/${encodeURIComponent(applicationId)}/interviews/${encodeURIComponent(interview.id)}`,
        {
            method: "DELETE", signal, headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ expectedUpdatedAt: interview.updatedAt, confirmErroneousRemoval: true }),
        },
    );
}

export function cancelInterview(interview: CareerInterviewDto, signal: AbortSignal) {
    return saveInterview(interview.applicationId, {
        roundNumber: interview.roundNumber, title: interview.title, interviewType: interview.interviewType,
        scheduledAt: interview.scheduledAt, timeZone: interview.timeZone,
        interviewerName: interview.interviewerName, meetingUrl: interview.meetingUrl,
        status: "CANCELLED", preparationNotes: interview.preparationNotes,
        questionsAsked: interview.questionsAsked, feedback: interview.feedback,
        expectedUpdatedAt: interview.updatedAt,
    }, signal, interview.id);
}
