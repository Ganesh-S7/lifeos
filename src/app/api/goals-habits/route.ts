import { prisma } from "@/lib/prisma";
import { overviewQuerySchema } from "@/features/goals-habits/schemas/foundation-schema";
import { habitJson, withHabitSession } from "@/features/goals-habits/server/habit-handler";
import { readGoalsHabitsOverview } from "@/features/goals-habits/server/overview-service";
import { viewerCalendarDate } from "@/features/goals-habits/utils/calendar";

export function GET(request: Request) {
    return withHabitSession(request, async (userId) => {
        const { days, timeZone } = overviewQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
        return habitJson(await readGoalsHabitsOverview(prisma, userId, viewerCalendarDate(timeZone), days));
    });
}
