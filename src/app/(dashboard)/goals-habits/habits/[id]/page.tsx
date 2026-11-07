import { HabitDetailPage } from "@/features/goals-habits/components/habit-detail-page";

export const metadata = { title: "Habit details" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <HabitDetailPage id={id} />;
}
