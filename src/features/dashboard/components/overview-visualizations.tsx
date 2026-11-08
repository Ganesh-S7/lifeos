"use client";

import { ChartPanel, ChartSwitcher } from "@/components/ui/chart-switcher";
import { IncomeExpensesChart, WeightTrendChart } from "./overview-analysis";
import { SpendingOverview } from "./spending-overview";
import { CareerSnapshot, OpenGoalsPreview } from "./dashboard-previews";

export function OverviewVisualizations() {
  return (
    <ChartSwitcher
      label="Your trends"
      options={[
        { value: "cash-flow", label: "Cash flow" },
        { value: "weight", label: "Weight" },
        { value: "spending", label: "Spending" },
      ]}
    >
      <div className="contents md:grid md:min-w-0 md:gap-4 xl:grid-cols-2">
        <ChartPanel value="cash-flow">
          <IncomeExpensesChart />
        </ChartPanel>
        <ChartPanel value="weight">
          <WeightTrendChart />
        </ChartPanel>
      </div>
      <div className="contents md:block md:@container">
        <div className="contents md:grid md:min-w-0 md:grid-cols-2 md:gap-4 @min-[960px]:grid-cols-[minmax(0,4fr)_minmax(0,3fr)_minmax(0,3fr)]">
          <ChartPanel value="spending">
            <div className="min-w-0 md:col-span-2 @min-[960px]:col-span-1"><SpendingOverview /></div>
          </ChartPanel>
          <OpenGoalsPreview />
          <CareerSnapshot />
        </div>
      </div>
    </ChartSwitcher>
  );
}
