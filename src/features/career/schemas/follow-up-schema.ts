import { z } from "zod";
import { careerTimeZoneSchema } from "./career-request-schema";

export const followUpDateSchema = z.iso.date().refine((date) => date >= "1000-01-01", "Use a date from year 1000 onward.");
export const careerFollowUpClearSchema = z.strictObject({
    expectedUpdatedAt: z.iso.datetime({ precision: 3 }),
});
export const careerFollowUpSaveSchema = careerFollowUpClearSchema.extend({
    nextFollowUpOn: followUpDateSchema,
    followUpNote: z.string().trim().max(10_000).nullish(),
});
export const careerFollowUpListSchema = z.strictObject({
    view: z.enum(["OVERDUE", "TODAY", "UPCOMING", "ALL"]).default("ALL"),
    timeZone: careerTimeZoneSchema,
    limit: z.string().regex(/^(?:[1-9]\d?|100)$/).default("20").transform(Number),
    after: z.string().max(512).transform((value, context) => {
        let raw: unknown;
        try { raw = JSON.parse(value); } catch { raw = null; }
        const cursor = z.strictObject({ date: followUpDateSchema, id: z.string().min(1).max(191) }).safeParse(raw);
        if (!cursor.success) {
            context.addIssue({ code: "custom", message: "Invalid follow-up page cursor." });
            return z.NEVER;
        }
        return cursor.data;
    }).optional(),
});
export type CareerFollowUpSave = z.output<typeof careerFollowUpSaveSchema>;
export type CareerFollowUpClear = z.output<typeof careerFollowUpClearSchema>;
export type CareerFollowUpList = z.output<typeof careerFollowUpListSchema>;
