import { handleHabits } from "@/features/goals-habits/server/habit-handler";

export const GET = (request: Request) => handleHabits(request);
export const POST = (request: Request) => handleHabits(request);
