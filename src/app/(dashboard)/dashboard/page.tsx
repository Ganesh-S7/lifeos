import { DashboardHistory } from "@/features/dashboard/components/dashboard-history";
import { CareerSnapshot, OpenGoalsPreview } from "@/features/dashboard/components/dashboard-previews";
import { OverviewStats } from "@/features/dashboard/components/overview-stats";
import { HealthOverview } from "@/features/dashboard/components/health-overview";
import { RecentActivity } from "@/features/dashboard/components/recent-activity";
import { DashboardAnalytics } from "@/features/dashboard/components/dashboard-analytics";

export default function DashboardPage() {
    return (
        <div className="@container space-y-4 lg:space-y-8">
            <DashboardHistory>
                <OverviewStats />
                <HealthOverview />
                <DashboardAnalytics />
                <div className="grid min-w-0 items-stretch gap-4 @min-[640px]:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]">
                    <OpenGoalsPreview />
                    <CareerSnapshot />
                </div>
                <RecentActivity />
            </DashboardHistory>
        </div>
    );
}
