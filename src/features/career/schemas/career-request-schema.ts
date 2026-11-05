import { z } from "zod";
import { CareerApplicationStatus, CareerInterviewStatus, CareerInterviewType } from "../../../generated/prisma/enums";
import { isValidIanaTimeZone } from "../utils/interview-time";

const label = z.string().trim().min(1).max(191);
const notes = z.string().trim().max(10_000).nullish();
const url = z.url({ protocol: /^https?$/ }).max(2048).nullish();
const calendarDate = z.iso.date().refine((value) => value >= "1000-01-01", "Use a date from year 1000 onward.");
const salaryPattern = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/;
const salary = z.string().regex(salaryPattern, "Enter a non-negative decimal amount with up to two decimal places.");

function salaryMinorUnits(value: string) {
    const [whole, fraction = ""] = value.split(".");
    return BigInt(whole + fraction.padEnd(2, "0"));
}

export const careerApplicationStatusSchema = z.enum(CareerApplicationStatus);
export const careerInterviewStatusSchema = z.enum(CareerInterviewStatus);
export const careerInterviewTypeSchema = z.enum(CareerInterviewType);
export const careerInterviewInstantSchema = z.iso.datetime({ offset: true }).refine((value) => {
    const instant = new Date(value);
    return Number.isFinite(instant.getTime()) && instant.getUTCFullYear() >= 1000 && instant.getUTCFullYear() <= 9999;
}, "Use a timestamp between years 1000 and 9999.");

const applicationMetadata = z.strictObject({
    company: label,
    role: label,
    location: label.nullish(),
    jobDescription: notes,
    jobUrl: url,
    employmentType: label.nullish(),
    workMode: label.nullish(),
    applicationSource: label.nullish(),
    appliedOn: calendarDate.nullish(),
    expectedSalaryMin: salary.nullish(),
    expectedSalaryMax: salary.nullish(),
    salaryCurrency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).nullish(),
    resumeLabel: label.nullish(),
    recruiterName: label.nullish(),
    recruiterEmail: z.email().max(254).nullish(),
    recruiterPhone: label.nullish(),
    notes,
    nextFollowUpOn: calendarDate.nullish(),
    followUpNote: notes,
});

function validateSalary(input: z.output<typeof applicationMetadata>, context: z.RefinementCtx) {
    const { expectedSalaryMin: min, expectedSalaryMax: max, salaryCurrency } = input;
    if ((min != null || max != null) && !salaryCurrency) {
        context.addIssue({ code: "custom", path: ["salaryCurrency"], message: "Provide a currency for the salary amount." });
    }
    if (min != null && max != null && salaryPattern.test(min) && salaryPattern.test(max) &&
        salaryMinorUnits(min) > salaryMinorUnits(max)) {
        context.addIssue({ code: "custom", path: ["expectedSalaryMax"], message: "Maximum salary must be at least the minimum." });
    }
}

export const careerApplicationCreateSchema = applicationMetadata.extend({
    status: careerApplicationStatusSchema.default("INTERESTED"),
}).superRefine(validateSalary);

export const careerApplicationUpdateSchema = applicationMetadata.extend({
    expectedUpdatedAt: z.iso.datetime({ precision: 3 }),
}).superRefine(validateSalary);

export const careerApplicationArchiveSchema = z.strictObject({ archived: z.boolean() });

export const careerTimeZoneSchema = z.string().trim().max(100).refine(isValidIanaTimeZone, "Provide a valid IANA timezone.");

export const careerInterviewRequestSchema = z.strictObject({
    roundNumber: z.number().int().min(1).max(2_147_483_647),
    title: label,
    interviewType: careerInterviewTypeSchema,
    scheduledAt: careerInterviewInstantSchema.nullish(),
    timeZone: careerTimeZoneSchema.nullish(),
    interviewerName: label.nullish(),
    meetingUrl: url,
    status: careerInterviewStatusSchema.default("PLANNED"),
    preparationNotes: notes,
    questionsAsked: notes,
    feedback: notes,
}).superRefine((input, context) => {
    if ((input.scheduledAt != null) !== (input.timeZone != null) ||
        (input.status === "SCHEDULED" && input.scheduledAt == null)) {
        context.addIssue({ code: "custom", path: ["scheduledAt"], message: "Provide a scheduled time and timezone together." });
    }
});

export const careerStatusChangeSchema = z.strictObject({
    status: careerApplicationStatusSchema,
    expectedStatusVersion: z.number().int().min(0).max(2_147_483_647),
    confirmReopen: z.boolean().default(false),
});

export const careerApplicationParamsSchema = z.strictObject({
    id: z.string().min(1).max(191),
});

export const careerApplicationListSchema = z.strictObject({
    q: z.string().trim().min(1).max(191).optional(),
    status: careerApplicationStatusSchema.optional(),
    location: label.optional(),
    workMode: label.optional(),
    employmentType: label.optional(),
    sort: z.enum(["updated-desc", "applied-desc", "applied-asc", "company-asc"]).default("updated-desc"),
    archived: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
    limit: z.string().regex(/^(?:[1-9]\d?|100)$/).default("50").transform(Number),
    offset: z.string().regex(/^(?:0|[1-9]\d{0,5})$/).default("0").transform(Number),
});

export type CareerApplicationCreate = z.output<typeof careerApplicationCreateSchema>;
export type CareerApplicationUpdate = z.output<typeof careerApplicationUpdateSchema>;
export type CareerApplicationList = z.output<typeof careerApplicationListSchema>;
export type CareerStatusChange = z.output<typeof careerStatusChangeSchema>;
