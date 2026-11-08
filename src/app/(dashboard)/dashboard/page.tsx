import { DashboardHistory } from "@/features/dashboard/components/dashboard-history";
import { CareerSnapshot, OpenGoalsPreview, TodayHabitsPreview } from "@/features/dashboard/components/dashboard-previews";
import { OverviewStats } from "@/features/dashboard/components/overview-stats";
import { HealthOverview } from "@/features/dashboard/components/health-overview";
import { RecentActivity } from "@/features/dashboard/components/recent-activity";
import { OverviewAnalysis } from "@/features/dashboard/components/overview-analysis";
import { SpendingOverview } from "@/features/dashboard/components/spending-overview";

export default function DashboardPage() {
    return (
        <div className="@container space-y-4 lg:space-y-8">
            <DashboardHistory>
                <OverviewStats />
                <HealthOverview />
                <div className="grid min-w-0 items-stretch gap-4 @min-[800px]:grid-cols-[minmax(0,13fr)_minmax(0,7fr)]">
                    <SpendingOverview />
                    <TodayHabitsPreview />
                </div>
                <OverviewAnalysis />
                <div className="grid min-w-0 items-stretch gap-4 @min-[640px]:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]">
                    <OpenGoalsPreview />
                    <CareerSnapshot />
                </div>
                <RecentActivity />
            </DashboardHistory>
        </div>
    );
}
