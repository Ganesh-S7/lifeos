import { formatDateValue, parseDateValue } from "../../../lib/utils/date";
import type { FinanceData, FinanceTransaction } from "../types/finance";
import { financialSnapshot, monthlyActivity } from "./finance-calculations";
import { activityInPeriod } from "./finance-comparisons";

export interface FinanceChartPoint {
    month: string;
    income: number;
    expenses: number;
    netWorth: number | null;
}

export function financeChartMonths(today: string) {
    const date = parseDateValue(today);
    return Array.from({ length: 6 }, (_, index) => new Date(date.getFullYear(), date.getMonth() - 5 + index, 1));
}

export function buildFinanceCashFlowChartData(transactions: Pick<FinanceTransaction, "date" | "type" | "amount">[], today: string) {
    return financeChartMonths(today).map((start, index) => {
        const first = formatDateValue(start);
        const { income, expenses } = index === 5 ? activityInPeriod(transactions, first, today)
            : monthlyActivity(transactions, first.slice(0, 7));
        return { month: start.toLocaleDateString("en-IN", { month: "short" }), income, expenses };
    });
}

/** Missing historical positions stay unavailable; only API snapshots supply past values. */
export function buildFinanceChartData(data: FinanceData, today = new Date()): FinanceChartPoint[] {
    const history = data.positionHistory ?? [];
    const current = financialSnapshot(data);
    const day = formatDateValue(today);
    const cashFlow = buildFinanceCashFlowChartData(data.transactions, day);
    const hasPosition = history.length > 0 ||
        data.accounts.length + data.investments.length + data.liabilities.length > 0;

    return financeChartMonths(day).map((start, index) => {
        const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
        const latest = history
            .filter((snapshot) => {
                const time = Date.parse(snapshot.recordedAt);
                return time >= start.getTime() && time < end.getTime() && time <= today.getTime();
            })
            .reduce<(typeof history)[number] | undefined>((previous, snapshot) =>
                !previous || Date.parse(snapshot.recordedAt) >= Date.parse(previous.recordedAt)
                    ? snapshot : previous, undefined);
        return {
            ...cashFlow[index],
            netWorth: index === 5
                ? hasPosition ? current.netWorth : null
                : latest ? latest.bank + latest.investments - latest.debt : null,
        };
    });
}
