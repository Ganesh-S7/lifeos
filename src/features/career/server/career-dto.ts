import type { CareerApplication, CareerApplicationStatusHistory, CareerInterview } from "../../../generated/prisma/client";
import { formatUtcDateValue } from "../../../lib/utils/date";

export function careerApplicationSummaryDto(row: CareerApplication) {
    return {
        id: row.id,
        company: row.company,
        role: row.role,
        status: row.status,
        statusVersion: row.statusVersion,
        location: row.location,
        workMode: row.workMode,
        employmentType: row.employmentType,
        appliedOn: row.appliedOn && formatUtcDateValue(row.appliedOn),
        nextFollowUpOn: row.nextFollowUpOn && formatUtcDateValue(row.nextFollowUpOn),
        archivedAt: row.archivedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
    };
}

export function careerInterviewDto(row: CareerInterview) {
    return {
        id: row.id,
        applicationId: row.applicationId,
        roundNumber: row.roundNumber,
        title: row.title,
        interviewType: row.interviewType,
        scheduledAt: row.scheduledAt?.toISOString() ?? null,
        timeZone: row.timeZone,
        interviewerName: row.interviewerName,
        meetingUrl: row.meetingUrl,
        status: row.status,
        preparationNotes: row.preparationNotes,
        questionsAsked: row.questionsAsked,
        feedback: row.feedback,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
    };
}

function careerStatusHistoryDto(row: CareerApplicationStatusHistory) {
    return {
        id: row.id,
        applicationId: row.applicationId,
        fromStatus: row.fromStatus,
        toStatus: row.toStatus,
        changedAt: row.changedAt.toISOString(),
    };
}

export function careerApplicationDetailDto(row: CareerApplication & {
    interviews: CareerInterview[];
    statusHistory: CareerApplicationStatusHistory[];
}) {
    return {
        ...careerApplicationSummaryDto(row),
        jobDescription: row.jobDescription,
        jobUrl: row.jobUrl,
        applicationSource: row.applicationSource,
        expectedSalaryMin: row.expectedSalaryMin?.toFixed(2) ?? null,
        expectedSalaryMax: row.expectedSalaryMax?.toFixed(2) ?? null,
        salaryCurrency: row.salaryCurrency,
        resumeLabel: row.resumeLabel,
        recruiterName: row.recruiterName,
        recruiterEmail: row.recruiterEmail,
        recruiterPhone: row.recruiterPhone,
        notes: row.notes,
        followUpNote: row.followUpNote,
        interviews: row.interviews.map(careerInterviewDto),
        statusHistory: row.statusHistory.map(careerStatusHistoryDto),
    };
}

export type CareerApplicationSummaryDto = ReturnType<typeof careerApplicationSummaryDto>;
export type CareerApplicationDetailDto = ReturnType<typeof careerApplicationDetailDto>;
export type CareerInterviewDto = ReturnType<typeof careerInterviewDto>;
