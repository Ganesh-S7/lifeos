import { GoalDetailPage } from "@/features/goals-habits/components/goal-detail-page";

export default async function GoalRoute({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <GoalDetailPage id={id} />;
}
