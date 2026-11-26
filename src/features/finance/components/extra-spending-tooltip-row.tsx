import { formatCurrency } from "@/lib/utils/currency";
import { extraSpending, type CashFlowValues } from "../utils/spending-insights";

export function ExtraSpendingTooltipRow({ point }: { point?: CashFlowValues }) {
    const amount = extraSpending(point);
    return amount === null ? null : <p className="mt-1" style={{ color: "var(--chart-expenses)" }}>
        Extra spending: {formatCurrency(amount, Number.isInteger(amount) ? 0 : 2)}
    </p>;
}
