import { handleHabitCompletion } from "@/features/goals-habits/server/habit-tracking-handler";

type Context = { params: Promise<{ id: string; date: string }> };

export const PUT = (request: Request, { params }: Context) => handleHabitCompletion(request, params);
export const DELETE = (request: Request, { params }: Context) => handleHabitCompletion(request, params);
