import { prisma } from "@/lib/prisma";
import { habitListSchema } from "@/features/goals-habits/schemas/foundation-schema";
import { habitJson, withHabitSession } from "@/features/goals-habits/server/habit-handler";
import { readHabitWeek } from "@/features/goals-habits/server/habit-week-service";
import { viewerCalendarDate } from "@/features/goals-habits/utils/calendar";

const query = habitListSchema.pick({ offset: true }).extend({
    timeZone: habitListSchema.shape.timeZone.removeDefault(),
});

export function GET(request: Request) {
    return withHabitSession(request, async (owner) => {
        const { offset, timeZone } = query.parse(Object.fromEntries(new URL(request.url).searchParams));
        return habitJson(await readHabitWeek(prisma, owner, viewerCalendarDate(timeZone), offset));
    });
}
