import { categoryNameKey } from "./expense-categories";
import type { FinanceTransaction } from "../types/finance";

export type CashFlowValues = { income?: number | null; expenses?: number | null; savings?: number | null };

/** Display-only detail: never changes the recorded series or floored savings. */
export function extraSpending(point: CashFlowValues | undefined): number | null {
    if (!point || typeof point.income !== "number" || typeof point.expenses !== "number" ||
        !Number.isFinite(point.income) || !Number.isFinite(point.expenses) ||
        point.savings !== 0 || point.expenses <= point.income) return null;
    return Math.round(point.expenses * 100 - point.income * 100) / 100;
}

/** Calendar DATE labels use the viewer-local today supplied by the caller. */
export function foodAndGroceriesSpending(transactions: FinanceTransaction[], today: string) {
    const start = `${today.slice(0, 7)}-01`;
    const minorTotal = transactions.reduce((total, transaction) => {
        const category = categoryNameKey(transaction.category ?? "");
        return transaction.type === "expense" && transaction.date >= start && transaction.date <= today &&
            (category === "food" || category === "groceries" || category === "grocery")
            ? total + Math.round(transaction.amount * 100) : total;
    }, 0);
    const elapsedDays = Number(today.slice(8, 10));
    const total = minorTotal / 100;
    return { total, dailyAverage: total / elapsedDays };
}
