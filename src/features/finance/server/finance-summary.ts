import type { PrismaClient } from "../../../generated/prisma/client";
import { cashFlowTransactionTypes, equivalentElapsedCalendarPeriods } from "../utils/finance-comparisons";
import { decimalFromMinorUnits, minorUnits } from "./finance-ledger";

type FinanceSummaryClient = Pick<PrismaClient, "$transaction" | "financeTransaction">;
const dateValue = (date: string) => new Date(`${date}T00:00:00.000Z`);

export async function readFinanceSummary(client: FinanceSummaryClient, userId: string, today: string) {
    const periods = equivalentElapsedCalendarPeriods(today);
    const group = (from: string, through: string) => client.financeTransaction.groupBy({
        by: ["type"],
        where: { userId, date: { gte: dateValue(from), lte: dateValue(through) }, type: { in: [...cashFlowTransactionTypes] } },
        _sum: { amount: true },
    });
    const [current, previous] = await client.$transaction([
        group(periods.currentStart, periods.currentEnd),
        group(periods.previousStart, periods.previousEnd),
    ], { isolationLevel: "RepeatableRead" });

    function totals(rows: typeof current) {
        const [incomeType, expenseType] = cashFlowTransactionTypes;
        const amount = (type: typeof cashFlowTransactionTypes[number]) => {
            const sum = rows.find((row) => row.type === type)?._sum.amount;
            return sum ? minorUnits(sum) : BigInt(0);
        };
        return { income: amount(incomeType), expenses: amount(expenseType) };
    }
    function serialize({ income, expenses }: ReturnType<typeof totals>) {
        return {
            income: decimalFromMinorUnits(income).toFixed(2),
            expenses: decimalFromMinorUnits(expenses).toFixed(2),
            netCashFlow: decimalFromMinorUnits(income - expenses).toFixed(2),
        };
    }
    const monthToDate = totals(current);
    const prior = totals(previous);
    return {
        monthToDate: { from: periods.currentStart, through: periods.currentEnd, hasActivity: current.length > 0, ...serialize(monthToDate) },
        comparison: {
            previous: { from: periods.previousStart, through: periods.previousEnd, hasActivity: previous.length > 0, ...serialize(prior) },
            change: serialize({ income: monthToDate.income - prior.income, expenses: monthToDate.expenses - prior.expenses }),
        },
    };
}
