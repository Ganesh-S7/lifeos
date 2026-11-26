const source = (path) => JSON.stringify(new URL(`../../src/${path}.ts`, import.meta.url).href);

export function dashboardWidgetStub(finance = "undefined") {
    return `import { useDashboardHealth } from ${source("features/dashboard/hooks/use-dashboard-health")};
        import { buildFinanceCashFlowChartData, financeChartMonths } from ${source("features/finance/utils/finance-chart-data")};
        import { categorySpending } from ${source("features/finance/utils/finance-calculations")};
        import { cashFlowTransactionTypes, compareValues, monthlyActivityComparison } from ${source("features/finance/utils/finance-comparisons")};
        import { getRecentHealthLogs } from ${source("features/health/utils/health-calculations")};
        import { financeTrendStart } from ${source("features/dashboard/types/finance-trend")};
        import { formatDateValue } from ${source("lib/utils/date")};
        const getFinance = () => (${finance});
        const healthResult = () => {
            const {ready, failed, logs, targets, retry} = useDashboardHealth();
            return {data: ready ? {logs, targets} : undefined, error: failed ? 'Unavailable' : undefined, retry};
        };
        const financeResult = (state, data) => ({data: state?.ready ? data : undefined,
            error: state?.loadError || (state?.refreshError ? 'Finance refresh failed' : undefined),
            refreshing: state?.refreshing, retry: state?.retry});
        export function useDashboardSnapshot() {
            const state = getFinance();
            const activity = monthlyActivityComparison(state?.data?.transactions ?? [], new Date());
            return {finance: financeResult(state, {monthToDate: activity.current, comparison: {previous: activity.previous}}),
                measurements: healthResult()};
        }
        export function financeDashboardComparison(data, key) {
            return compareValues(data.monthToDate[key], data.comparison.previous[key], key === 'expenses');
        }
        export function useWidgetResource(widget, _owner, _version, _enabled, range) { return useDashboardWidget(widget, "finance", false, range); }
        export function useDashboardWidget(widget, _module, _lazy, range) {
            if (widget === 'weightTrend' || widget === 'recentHealth') {
                const result = healthResult();
                const logs = result.data?.logs;
                const today = formatDateValue(new Date());
                const month = financeTrendStart(today.slice(0, 7), range ?? '3M');
                return {...result, data: !logs ? undefined : widget === 'recentHealth' ? getRecentHealthLogs(logs, 5)
                    : logs.filter(point => point.date <= today && (!month || point.date >= month + '-01') && Number.isFinite(point.weightKg) && point.weightKg > 0)
                        .map(({date,weightKg}) => ({date,weightKg})).sort((a,b) => a.date.localeCompare(b.date))};
            }
            const state = getFinance();
            const today = formatDateValue(new Date());
            const entries = state?.data?.transactions ?? [];
            return financeResult(state, widget === 'financeTrend' ? state?.trend ?? buildFinanceCashFlowChartData(entries, today)
                .map(({income, expenses}, index) => ({month: formatDateValue(financeChartMonths(today)[index]).slice(0,7), source:'live', income, expenses, savings:Math.max(0, income - expenses)}))
                .filter(({month}) => entries.some(({date, type}) => date.startsWith(month) && date <= today && cashFlowTransactionTypes.includes(type)))
                : categorySpending(entries.filter((entry) => entry.date <= today), today.slice(0,7)));
        }`;
}
