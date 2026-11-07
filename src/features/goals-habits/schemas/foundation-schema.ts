import { z } from "zod";
import { GoalStatus, GoalTrackingType, GoalsHabitsCategory, HabitLifecycleState, HabitFrequencyType, HabitRestoreState } from "../../../generated/prisma/enums";
import { isCalendarDate, isIanaTimeZone } from "../utils/calendar";
import { decimalMinorUnits, isMeasurableDecimal } from "../utils/decimal";

const label = z.string().trim().min(1).max(191);
const description = z.string().trim().max(10_000).nullish();
export const calendarDateSchema = z.string().refine(isCalendarDate, "Enter a real calendar date from year 1000 through 9999.");
export const timeZoneSchema = z.string().trim().max(100).refine(isIanaTimeZone, "Use a valid IANA timezone.");
export const versionSchema = z.number().int().min(0).max(2_147_483_647);
export const measurableDecimalSchema = z.string().refine(isMeasurableDecimal, "Use a non-negative amount with up to two decimal places.");
export const positiveDecimalSchema = measurableDecimalSchema.refine((value) => !isMeasurableDecimal(value) || decimalMinorUnits(value) > BigInt(0), "Target must be positive.");
export const categorySchema = z.enum(GoalsHabitsCategory);
export const goalStatusSchema = z.enum(GoalStatus);
export const goalTrackingTypeSchema = z.enum(GoalTrackingType);
export const habitLifecycleStateSchema = z.enum(HabitLifecycleState);
export const habitFrequencyTypeSchema = z.enum(HabitFrequencyType);

const goalFields = { title: label, category: categorySchema.nullish(), description, targetDate: calendarDateSchema.nullish() };
export const goalCreateSchema = z.discriminatedUnion("trackingType", [
    z.strictObject({ ...goalFields, trackingType: z.literal("OUTCOME"), status: goalStatusSchema.default("NOT_STARTED") }),
    z.strictObject({ ...goalFields, trackingType: z.literal("MEASURABLE"), status: goalStatusSchema.default("NOT_STARTED"),
        currentValue: measurableDecimalSchema.default("0"), targetValue: positiveDecimalSchema, unit: label }),
    z.strictObject({ ...goalFields, trackingType: z.literal("MILESTONE"), status: goalStatusSchema.default("NOT_STARTED"),
        milestones: z.array(label).max(1000).optional() }),
]);
// trackingType is deliberately absent and rejected, including no-op type edits.
export const goalUpdateSchema = z.strictObject({
    title: label.optional(), category: categorySchema.nullish(), description, targetDate: calendarDateSchema.nullish(),
    currentValue: measurableDecimalSchema.optional(), targetValue: positiveDecimalSchema.optional(), unit: label.optional(), expectedVersion: versionSchema,
});
export function validateGoalUpdate(trackingType: z.infer<typeof goalTrackingTypeSchema>, body: unknown) {
    return goalUpdateSchema.refine((input) => trackingType === "MEASURABLE" ||
        [input.currentValue, input.targetValue, input.unit].every((value) => value === undefined),
    "Only measurable goals accept numeric progress and units.").parse(body);
}
export const goalStatusChangeSchema = z.strictObject({ status: goalStatusSchema, expectedVersion: versionSchema });
export const confirmedDeleteSchema = z.strictObject({ confirmDelete: z.literal(true), expectedVersion: versionSchema });
export const milestoneCreateSchema = z.strictObject({ title: label, position: z.number().int().min(0).max(2_147_483_647), expectedVersion: versionSchema });
export const milestoneUpdateSchema = z.strictObject({ title: label.optional(), isCompleted: z.boolean().optional(), expectedVersion: versionSchema });
export const milestoneOrderSchema = z.strictObject({ milestoneIds: z.array(label).max(1000).refine((ids) => new Set(ids).size === ids.length, "Milestone IDs must be unique."), expectedVersion: versionSchema });

const weekdays = z.array(z.number().int().min(1).max(7)).max(7).refine((days) => new Set(days).size === days.length, "Weekdays must be unique.").transform((days) => [...days].sort((a, b) => a - b));
export const habitScheduleSchema = z.discriminatedUnion("frequencyType", [
    z.strictObject({ frequencyType: z.literal("DAILY"), selectedWeekdays: weekdays.refine((days) => days.length === 0).default([]), weeklyTarget: z.null().default(null) }),
    z.strictObject({ frequencyType: z.literal("SELECTED_DAYS"), selectedWeekdays: weekdays.refine((days) => days.length > 0), weeklyTarget: z.null().default(null) }),
    z.strictObject({ frequencyType: z.literal("WEEKLY_TARGET"), selectedWeekdays: weekdays.refine((days) => days.length === 0).default([]), weeklyTarget: z.number().int().min(1).max(7) }),
]);
export const habitConfigurationSchema = z.strictObject({
    lifecycleState: habitLifecycleStateSchema, frequencyType: habitFrequencyTypeSchema,
    selectedWeekdays: weekdays, weeklyTarget: z.number().int().min(1).max(7).nullable(), restoreState: z.enum(HabitRestoreState).nullable(),
}).superRefine((value, context) => {
    const schedule = habitScheduleSchema.safeParse({ frequencyType: value.frequencyType, selectedWeekdays: value.selectedWeekdays, weeklyTarget: value.weeklyTarget });
    if (!schedule.success) context.addIssue({ code: "custom", path: ["frequencyType"], message: "Invalid frequency configuration." });
    if ((value.lifecycleState === "ARCHIVED") !== (value.restoreState !== null)) context.addIssue({ code: "custom", path: ["restoreState"], message: "Only archived periods retain an Active or Paused restore state." });
});
const habitFields = { name: label, description, category: categorySchema.nullish(), goalId: label.nullish() };
export const habitCreateSchema = z.strictObject({ ...habitFields, schedule: habitScheduleSchema });
export const habitScheduleChangeSchema = z.strictObject({ schedule: habitScheduleSchema, expectedVersion: versionSchema });
export const habitUpdateSchema = z.strictObject({ name: label.optional(), description, category: categorySchema.nullish(),
    goalId: label.nullish(), ...habitScheduleChangeSchema.partial({ schedule: true }).shape });
export const habitLifecycleChangeSchema = z.strictObject({ action: z.enum(["PAUSE", "RESUME", "ARCHIVE", "RESTORE"]), expectedVersion: versionSchema });
export const habitDateQuerySchema = z.strictObject({ timeZone: timeZoneSchema.default("UTC") });
export const habitListSchema = habitDateQuerySchema.extend({
    view: z.enum(["ACTIVE", "PAUSED", "ARCHIVED", "ALL"]).default("ACTIVE"),
    limit: z.string().regex(/^(?:[1-9]\d?|100)$/).default("20").transform(Number),
    offset: z.string().regex(/^(?:0|[1-9]\d{0,5})$/).default("0").transform(Number),
});
export const completionCorrectionSchema = z.strictObject({ timeZone: timeZoneSchema, confirmBackdate: z.boolean().default(false) });
export const calendarQuerySchema = z.strictObject({ month: z.string().regex(/^\d{4}-\d{2}$/).refine((month) => isCalendarDate(`${month}-01`)), timeZone: timeZoneSchema });
export const overviewQuerySchema = z.strictObject({
    days: z.enum(["7", "30", "60"]).default("30").transform((value) => value === "7" ? 7 : value === "60" ? 60 : 30),
    timeZone: timeZoneSchema,
});
export const goalListSchema = z.strictObject({ view: z.enum(["ACTIVE", "HISTORY", "ALL"]).default("ACTIVE"), status: goalStatusSchema.optional(),
    sort: z.enum(["updated-desc", "target-asc", "created-desc", "title-asc"]).default("updated-desc"),
    limit: z.string().regex(/^(?:[1-9]\d?|100)$/).default("20").transform(Number), offset: z.string().regex(/^(?:0|[1-9]\d{0,5})$/).default("0").transform(Number) });

export type GoalCreate = z.output<typeof goalCreateSchema>;
export type GoalUpdate = z.output<typeof goalUpdateSchema>;
export type HabitCreate = z.output<typeof habitCreateSchema>;
