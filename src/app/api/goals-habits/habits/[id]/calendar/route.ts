import { handleHabitCalendar } from "@/features/goals-habits/server/habit-tracking-handler";

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) => handleHabitCalendar(request, params);
