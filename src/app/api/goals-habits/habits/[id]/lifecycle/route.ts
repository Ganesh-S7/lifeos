import { handleHabits } from "@/features/goals-habits/server/habit-handler";

export const PUT = (request: Request, { params }: { params: Promise<{ id: string }> }) => handleHabits(request, params);
