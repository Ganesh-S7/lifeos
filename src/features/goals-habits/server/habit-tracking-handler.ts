import { prisma } from "@/lib/prisma";
import { calendarDateSchema, calendarQuerySchema, completionCorrectionSchema } from "../schemas/foundation-schema";
import { viewerCalendarDate } from "../utils/calendar";
import { habitJson, habitParams, withHabitSession } from "./habit-handler";
import { readHabitCalendar, readTodayHabits, setHabitCompletion } from "./habit-tracking-service";

export function handleHabitCalendar(request: Request, params: Promise<{ id: string }>) {
    return withHabitSession(request, async (userId) => {
        const { id } = habitParams.parse(await params);
        const { month, timeZone } = calendarQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
        return habitJson(await readHabitCalendar(prisma, userId, id, month, viewerCalendarDate(timeZone)));
    });
}

export function handleHabitCompletion(request: Request, params: Promise<{ id: string; date: string }>) {
    return withHabitSession(request, async (userId) => {
        const { id, date } = habitParams.extend({ date: calendarDateSchema }).parse(await params);
        const { timeZone, confirmBackdate } = completionCorrectionSchema.parse(await request.json().catch(() => null));
        return habitJson(await setHabitCompletion(prisma, userId, id, date, viewerCalendarDate(timeZone), request.method === "PUT", confirmBackdate));
    });
}

const todayQuery = calendarQuerySchema.pick({ timeZone: true });

export function handleTodayHabits(request: Request) {
    return withHabitSession(request, async (userId) => {
        const { timeZone } = todayQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
        return habitJson(await readTodayHabits(prisma, userId, viewerCalendarDate(timeZone)));
    });
}
