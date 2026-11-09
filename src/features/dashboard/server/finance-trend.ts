import type { Prisma, PrismaClient } from "../../../generated/prisma/client";
import { categoryAmountSchema, firstLiveMonth, historicalColumns } from "../../finance/monthly/contracts";
import { minorUnits, decimalFromMinorUnits } from "../../finance/server/finance-ledger";
import { cashFlowTransactionTypes } from "../../finance/utils/finance-comparisons";
import { defaultFinanceTrendRange, financeTrendStart, type FinanceTrendPoint, type FinanceTrendRange } from "../types/finance-trend";

const zero = BigInt(0);
const [incomeType, expenseType] = cashFlowTransactionTypes;
const investmentColumn = historicalColumns.indexOf("Invest");
const categoryAmounts = categoryAmountSchema.array();
type MonthlyLedgerTotal = { month: string; income: Prisma.Decimal; expenses: Prisma.Decimal };
type HistoricalTotal = { categories: Prisma.JsonValue; total: Prisma.Decimal; income: Prisma.Decimal };

function historicalExpenses(snapshot: HistoricalTotal) {
    const categories = categoryAmounts.safeParse(snapshot.categories);
    if (!categories.success || categories.data.length !== historicalColumns.length ||
        !categories.data.every(({ name }, index) => name === historicalColumns[index])) return null;
    const amounts = categories.data.map(({ amount }) => BigInt(Math.round(amount * 100)));
    const total = minorUnits(snapshot.total);
    // The importer checks that TOTAL includes all supplied columns, including Invest.
    return amounts.reduce((sum, amount) => sum + amount, zero) === total ? total - amounts[investmentColumn] : null;
}

function point(month: string, source: FinanceTrendPoint["source"], income: bigint, expenses: bigint | null): FinanceTrendPoint {
    const rupees = (amount: bigint) => decimalFromMinorUnits(amount).toNumber();
    return { month, source, income: rupees(income), expenses: expenses === null ? null : rupees(expenses),
        savings: expenses === null ? null : rupees(income > expenses ? income - expenses : zero) };
}

export async function readFinanceTrend(client: Pick<PrismaClient, "monthlyFinanceSnapshot" | "$queryRaw">,
    userId: string, today: string, range: FinanceTrendRange = defaultFinanceTrendRange) {
    const currentMonth = today.slice(0, 7);
    const start = financeTrendStart(currentMonth, range);
    // Always use the ledger for the current month, including requests before the historical cutoff.
    const liveMonth = currentMonth < firstLiveMonth ? currentMonth : firstLiveMonth;
    const ledgerStart = `${start && start > liveMonth ? start : liveMonth}-01`;
    const [snapshots, ledger] = await Promise.all([
        start && start >= liveMonth ? [] : client.monthlyFinanceSnapshot.findMany({
            where: { userId, month: { lt: liveMonth, ...(start ? { gte: start } : {}) } },
            select: { month: true, categories: true, income: true, total: true },
            orderBy: { month: "asc" },
        }),
        client.$queryRaw<MonthlyLedgerTotal[]>`
            SELECT DATE_FORMAT(date, '%Y-%m') AS month,
                SUM(CASE WHEN type = ${incomeType} THEN amount ELSE 0 END) AS income,
                SUM(CASE WHEN type = ${expenseType} THEN amount ELSE 0 END) AS expenses
            FROM finance_transactions
            WHERE userId = ${userId} AND date >= ${ledgerStart} AND date <= ${today}
                AND type IN (${incomeType}, ${expenseType})
            GROUP BY DATE_FORMAT(date, '%Y-%m')
            ORDER BY month ASC
        `,
    ]);
    return [
        ...snapshots.map((snapshot) => point(snapshot.month, "historical", minorUnits(snapshot.income), historicalExpenses(snapshot))),
        ...ledger.map((entry) => point(entry.month, "live", minorUnits(entry.income), minorUnits(entry.expenses))),
    ];
}
