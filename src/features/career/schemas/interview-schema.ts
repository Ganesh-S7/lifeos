import { z } from "zod";
import { careerInterviewInstantSchema, careerInterviewRequestSchema, careerInterviewStatusSchema, careerInterviewTypeSchema, careerTimeZoneSchema } from "./career-request-schema";

export const careerInterviewUpdateSchema = careerInterviewRequestSchema.safeExtend({
    expectedUpdatedAt: z.iso.datetime({ precision: 3 }),
});

export const careerInterviewDeleteSchema = z.strictObject({
    expectedUpdatedAt: z.iso.datetime({ precision: 3 }),
    confirmErroneousRemoval: z.literal(true),
});

export const careerInterviewParamsSchema = z.strictObject({
    id: z.string().min(1).max(191),
    interviewId: z.string().min(1).max(191).optional(),
});

export const careerInterviewListSchema = z.strictObject({
    view: z.enum(["all", "upcoming", "today", "completed", "cancelled", "planned", "past"]).default("upcoming"),
    timeZone: careerTimeZoneSchema.default("UTC"),
    status: careerInterviewStatusSchema.optional(),
    interviewType: careerInterviewTypeSchema.optional(),
    applicationId: z.string().min(1).max(191).optional(),
    company: z.string().trim().min(1).max(191).optional(),
    from: z.iso.date().refine((value) => value >= "1000-01-01" && value < "9999-12-31").optional(),
    to: z.iso.date().refine((value) => value >= "1000-01-01" && value < "9999-12-31").optional(),
    after: z.string().max(512).transform((value, context) => {
        let raw: unknown;
        try { raw = JSON.parse(value); } catch { raw = null; }
        const cursor = z.strictObject({
            scheduledAt: careerInterviewInstantSchema.nullable(),
            id: z.string().min(1).max(191),
        }).safeParse(raw);
        if (!cursor.success) {
            context.addIssue({ code: "custom", message: "Invalid interview page cursor." });
            return z.NEVER;
        }
        return cursor.data;
    }).optional(),
    limit: z.string().regex(/^(?:[1-9]\d?|100)$/).default("20").transform(Number),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: "End date must be on or after the start date.", path: ["to"],
});

export type CareerInterviewRequest = z.output<typeof careerInterviewRequestSchema>;
export type CareerInterviewUpdate = z.output<typeof careerInterviewUpdateSchema>;
export type CareerInterviewDelete = z.output<typeof careerInterviewDeleteSchema>;
export type CareerInterviewList = z.output<typeof careerInterviewListSchema>;
