import { handleHabits } from "@/features/goals-habits/server/habit-handler";

type Context = { params: Promise<{ id: string }> };

export const GET = (request: Request, { params }: Context) => handleHabits(request, params);
export const PATCH = (request: Request, { params }: Context) => handleHabits(request, params);
export const DELETE = (request: Request, { params }: Context) => handleHabits(request, params);
