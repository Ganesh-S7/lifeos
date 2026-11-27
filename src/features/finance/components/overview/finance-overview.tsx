"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Button, DeleteModal, InfoTooltip, LoadError, Stat, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui";
import { FinanceQuickAdd } from "@/features/dashboard/components/quick-add";
import { useFinanceMutation } from "../../hooks/use-finance-mutation";
import { notify } from "@/lib/notifications";
import { formatCurrency } from "@/lib/utils/currency";
import { formatDateDisplay, formatDateValue } from "@/lib/utils/date";
import { financeActions, useFinance } from "../../store/finance-store";
import { categorySpending, financialSnapshot } from "../../utils/finance-calculations";
import { buildFinanceChartData } from "../../utils/finance-chart-data";
import { monthlyActivityComparison, overallPositionComparison } from "../../utils/finance-comparisons";
import { CategoryBreakdownChart } from "./category-breakdown-chart";
import { ChartPanel, ChartSwitcher } from "@/components/ui/chart-switcher";
import { OverviewCategoryTrend } from "./overview-category-trend";
import { FinanceCharts } from "./finance-charts";
import { FinanceOverviewSkeleton } from "./finance-overview-skeleton";
import { FinanceRefreshNotice } from "../finance-refresh-notice";
import { foodAndGroceriesSpending } from "../../utils/spending-insights";
import { subscribeDashboardClock, getDashboardClockSnapshot, getServerDashboardClockSnapshot } from "@/features/dashboard/utils/dashboard-clock";
import { CategoryBadge } from "../category-badge";
import { FinanceComparison } from "./finance-comparison";
import { FinanceManager, type ManagerKind } from "./finance-manager";
import { ManageFinancesDialog, type FinanceSection } from "./manage-finances-dialog";
import { NetWorthBreakdownDialog } from "./net-worth-breakdown-dialog";
import {
    Plus,
    ChevronDown,
    ArrowLeftRight,
    ArrowRight,
    Banknote,
    CreditCard,
    ShoppingBasket,
    ReceiptText,
    Scale,
    TrendingUp,
    Wallet,
} from "lucide-react";

export function FinanceOverview() {
    const { userId } = useFinance();
    return <FinanceOverviewContent key={userId ?? "signed-out"} />;
}

function FinanceOverviewContent() {
    const { userId, data, ready, loadError, refreshError, refreshing, retry } = useFinance();
    const [expenseOpen, setExpenseOpen] = useState(false);
    const [analyticsRevision, setAnalyticsRevision] = useState(0);
    const [transactionType, setTransactionType] = useState<"income" | "transfer">("income");
    const refreshAnalytics = () => setAnalyticsRevision(value => value + 1);
    const [manager, setManager] = useState<ManagerKind | null>(null);
    const [manageOpen, setManageOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<FinanceSection>("account");
    const [breakdownOpen, setBreakdownOpen] = useState(false);
    const [editId, setEditId] = useState<string>();
    const [target, setTarget] = useState<{ kind: ManagerKind; id: string; name: string; } | null>(null);
    const [error, setError] = useState("");
    const deletion = useFinanceMutation();
    useSyncExternalStore(subscribeDashboardClock, getDashboardClockSnapshot, getServerDashboardClockSnapshot);
    const now = new Date();
    const foodSpending = foodAndGroceriesSpending(data.transactions, formatDateValue(now));
    const month = formatDateValue(now).slice(0, 7);
    const snapshot = financialSnapshot(data);
    const positionComparisons = overallPositionComparison(snapshot, data.positionHistory, now);
    const activityComparisons = monthlyActivityComparison(data.transactions, now);
    const activity = activityComparisons.current;
    const categories = categorySpending(data.transactions, month);
    const recent = [...data.transactions].sort((a, b) =>
        b.date.localeCompare(a.date) || b.recordedAt.localeCompare(a.recordedAt)).slice(0, 5);
    const chartData = buildFinanceChartData(data, now);

    function open(kind: ManagerKind, id?: string) {
        setEditId(id);
        setManager(kind);
        setError("");
    }

    function openManage(tab: FinanceSection = "account") {
        setActiveTab(tab);
        setManageOpen(true);
        setError("");
    }

    async function remove() {
        if (!target) return;
        return deletion.run(async () => {
            if (target.kind === "account") await financeActions.deleteAccount(target.id);
            if (target.kind === "investment") await financeActions.deleteInvestment(target.id);
            if (target.kind === "liability") await financeActions.deleteLiability(target.id);
            if (target.kind === "transaction") await financeActions.deleteTransaction(target.id);
            return true;
        }, {
            onSuccess: () => {
                setError("");
                const label = target.kind === "account" ? "Bank account"
                    : target.kind === "investment" ? "Investment"
                        : target.kind === "liability" ? "Liability" : "Transaction";
                notify.success(`${label} deleted.`);
                setTarget(null);
                refreshAnalytics();
            },
            onError: (cause) => {
                setError(cause instanceof Error ? cause.message : "Could not delete item.");
                notify.error("Unable to delete this item.", {
                    description: "Review any linked transactions and try again.",
                });
            },
        });
    }

    const groups = [
        {
            kind: "account" as const,
            label: "Bank balance",
            value: snapshot.bank,
            icon: Wallet,
            comparison: positionComparisons.bank,
            description:
                data.accounts.length === 0
                    ? "No bank accounts yet"
                    : `${data.accounts.length} bank ${data.accounts.length === 1 ? "account" : "accounts"
                    }`,
            action: "View accounts",
        },
        {
            kind: "investment" as const,
            label: "Investments",
            value: snapshot.investments,
            icon: TrendingUp,
            comparison: positionComparisons.investments,
            description:
                data.investments.length === 0
                    ? "No investments yet"
                    : `${data.investments.length} ${data.investments.length === 1 ? "investment" : "investments"
                    }`,
            action: "View investments",
        },
        {
            kind: "liability" as const,
            label: "Outstanding debt",
            value: snapshot.debt,
            icon: CreditCard,
            comparison: positionComparisons.debt,
            description:
                data.liabilities.length === 0
                    ? "No liabilities yet"
                    : `${data.liabilities.length} ${data.liabilities.length === 1 ? "liability" : "liabilities"
                    }`,
            action: "View liabilities",
        },
    ];

    const monthCards = [
        {
            label: "Income",
            value: formatCurrency(activity.income),
            comparison: activityComparisons.income,
            unit: "currency" as const,
            icon: Banknote,
        },
        {
            label: "Expenses",
            value: formatCurrency(activity.expenses),
            comparison: activityComparisons.expenses,
            unit: "currency" as const,
            icon: ReceiptText,
        },
        {
            label: "Net cash flow",
            value: formatCurrency(activity.netCashFlow),
            comparison: activityComparisons.netCashFlow,
            unit: "currency" as const,
            icon: ArrowLeftRight,
        },
        {
            label: "Food & Groceries",
            value: formatCurrency(foodSpending.total),
            supporting: `${formatCurrency(foodSpending.dailyAverage, 2)}/day avg.`,
            comparison: null,
            unit: "currency" as const,
            icon: ShoppingBasket,
        },
    ];

    return (
        <div className="space-y-5 sm:space-y-7 lg:space-y-8">
            <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center lg:items-end">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-text-primary lg:text-3xl">Finance overview</h1>
                    <p className="mt-1 text-sm text-text-secondary">Your financial position and this month&apos;s activity.</p>
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                    <Button disabled={!ready} onClick={() => setExpenseOpen(true)}><Plus className="size-4" aria-hidden="true" /> Add Expense</Button>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="outline" disabled={!ready || !data.accounts.length}>More actions <ChevronDown className="size-4" aria-hidden="true" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => { setTransactionType("income"); open("transaction"); }}>Add Income</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => { setTransactionType("transfer"); open("transaction"); }}>Transfer</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </header>
            {error && <p role="alert" className="rounded-lg bg-danger-subtle p-3 text-sm text-danger">{error}</p>}
            {!ready ? (
                loadError ? <LoadError message={loadError} onRetry={retry} /> : <FinanceOverviewSkeleton />
            ) : (
                <>
                    <FinanceRefreshNotice
                        message={refreshError}
                        refreshing={refreshing}
                        onRetry={retry}
                    />
                    <section className="space-y-3" aria-labelledby="snapshot-title">
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 sm:gap-4">
                            <div className="min-w-0 flex-1 basis-48">
                                <div className="flex items-center gap-1.5">
                                    <h2 id="snapshot-title" className="text-base font-semibold text-text-primary">Overall financial snapshot</h2>
                                    <InfoTooltip label="About financial snapshot comparisons">Changes since last month use recorded monthly positions. Investment changes reflect recorded value, not investment returns.</InfoTooltip>
                                </div>
                                <p className="text-xs text-text-secondary">Current balances, valuations and debt</p>
                            </div>
                            <button type="button" className="min-h-11 w-fit shrink-0 whitespace-nowrap text-right text-xs font-medium text-primary hover:underline" onClick={() => openManage()}>Manage finances</button>
                        </div>
                        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
                            {groups.map((group) => (
                                <Stat
                                    compactMobile
                                    balanceMobileContent
                                    key={group.kind}
                                    icon={group.icon}
                                    className="md:min-h-48"
                                    label={group.label}
                                    value={formatCurrency(group.value)}
                                    description={group.description}
                                    footer={
                                        <FinanceComparison
                                            compact
                                            comparison={group.comparison}
                                            period="since last month"
                                            recordedValue={group.kind === "investment"}
                                        />
                                    }
                                    action={
                                        <button
                                            type="button"
                                            className="min-h-11 sm:min-h-0 text-left flex gap-1 items-center max-md:items-end max-md:pb-1 group text-xs font-medium text-primary hover:underline underline-offset-3"
                                            onClick={() => openManage(group.kind)}
                                        >
                                            {group.action} <ArrowRight size={10} className="group-hover:translate-x-0.5 duration-200 ease-in-out" />
                                        </button>
                                    }
                                />
                            ))}
                            <Stat
                                compactMobile
                                balanceMobileContent
                                icon={Scale}
                                className="md:min-h-48"
                                label="Net worth"
                                value={formatCurrency(snapshot.netWorth)}
                                description="Assets − liabilities"
                                labelInfo={<InfoTooltip label="About net worth">Bank balance + investments − outstanding debt</InfoTooltip>}
                                footer={
                                    <FinanceComparison
                                        compact
                                        comparison={positionComparisons.netWorth}
                                        period="since last month"
                                    />
                                }
                                action={
                                    <button
                                        type="button"
                                        className="min-h-11 sm:min-h-0 text-left flex gap-1 items-center max-md:items-end max-md:pb-1 group text-xs font-medium text-primary hover:underline underline-offset-3"
                                        onClick={() => setBreakdownOpen(true)}
                                    >
                                        View breakdown <ArrowRight size={10} className="group-hover:translate-x-1 duration-200 ease-in-out" />
                                    </button>
                                }
                            />
                        </div>
                    </section>
                    <section className="space-y-3" aria-labelledby="monthly-title">
                        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                            <div>
                                <div className="flex items-center gap-1.5">
                                    <h2 id="monthly-title" className="text-base font-semibold text-text-primary">Monthly overview</h2>
                                    <InfoTooltip label="About monthly overview">Income and ordinary spending through today. Net cash flow includes Untracked expenses; it measures reported activity, not account movements. Comparisons use the same elapsed days of the previous month, capped at that month&apos;s end.</InfoTooltip>
                                </div>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
                            {monthCards.map((item) => (
                                <Stat
                                    compactMobile
                                    balanceMobileContent
                                    key={item.label}
                                    icon={item.icon}
                                    className="md:min-h-30"
                                    label={item.label}
                                    value={item.value}
                                    description=""
                                    footer={
                                        item.supporting ? <span className="text-xs text-text-muted">{item.supporting}</span> : item.comparison && <FinanceComparison
                                            compact
                                            comparison={item.comparison}
                                            period="vs previous period"
                                            unit={item.unit}
                                        />
                                    }
                                />
                            ))}
                        </div>
                    </section>
                    <ChartSwitcher
                        label="Financial trends"
                        options={[
                            { value: "net-worth", label: "Net worth" },
                            { value: "cash-flow", label: "Cash flow" },
                        ]}
                    >
                        <FinanceCharts data={chartData} owner={userId ?? undefined} revision={analyticsRevision} positionHistory={data.positionHistory ?? []} />
                    </ChartSwitcher>
                    <ChartSwitcher label="Spending trends" options={[
                        { value: "by-category", label: "By category" },
                        { value: "monthly-trend", label: "Monthly trend" },
                    ]}>
                        <div className="grid min-w-0 grid-cols-1 items-stretch gap-4 xl:grid-cols-2">
                            <ChartPanel value="by-category" reserveSpace><CategoryBreakdownChart data={categories} /></ChartPanel>
                            <ChartPanel value="monthly-trend" reserveSpace><OverviewCategoryTrend /></ChartPanel>
                        </div>
                    </ChartSwitcher>
                    <section className="min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-5">
                        <div className="flex items-center justify-between">
                            <h2 className="text-sm font-semibold text-text-primary">Recent transactions</h2>
                            <Link href="/finance/expenses" className="text-sm text-primary hover:underline">Expenses</Link>
                        </div>
                        {recent.length === 0 && <p className="mt-4 text-sm text-text-muted">No transactions yet.</p>}
                        <div className="mt-3 divide-y divide-border-subtle">
                            {recent.map((item) => (
                                <div key={item.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-3 sm:flex sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
                                    <div className="min-w-0 max-w-full break-words">
                                        <p className="text-sm font-medium text-text-primary">{item.description}</p>
                                        <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 text-xs text-text-secondary">
                                            <span className="capitalize">{item.type.replaceAll("_", " ")}{item.isUntracked ? " · Untracked" : ""}</span>
                                            {item.category?.trim() && <><span aria-hidden="true">·</span><CategoryBadge category={item.category} /></>}
                                            <span aria-hidden="true">·</span>
                                            <span>{formatDateDisplay(item.date)}</span>
                                        </div>
                                    </div>
                                    <div className="grid max-w-40 grid-cols-2 items-center gap-x-2 gap-y-1 sm:flex sm:max-w-full sm:flex-wrap sm:gap-3">
                                        <span className="col-span-2 break-words text-right text-sm font-semibold tabular-nums text-text-primary">
                                            {item.type === "income" || item.type === "investment_sale" ? "+" : item.type === "transfer" ? "↔ " : "−"}{formatCurrency(item.amount)}
                                        </span>
                                        {item.type !== "expense" && <button className="min-h-11 px-2 text-xs text-primary sm:min-h-0 sm:px-0" onClick={() => open("transaction", item.id)}>Edit</button>}
                                        {item.type !== "expense" && <button className="min-h-11 px-2 text-xs text-danger sm:min-h-0 sm:px-0" onClick={() => setTarget({ kind: "transaction", id: item.id, name: item.description })}>Delete</button>}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                </>
            )}
            {expenseOpen && <FinanceQuickAdd kind="expense" close={() => setExpenseOpen(false)} onSaved={refreshAnalytics} />}
            <ManageFinancesDialog
                open={ready && manageOpen}
                activeTab={activeTab}
                error={error}
                onOpenChange={(open) => {
                    setManageOpen(open);
                    if (!open) setError("");
                }}
                onTabChange={(tab) => {
                    setActiveTab(tab);
                    setError("");
                }}
                onAdd={(tab) => open(tab)}
                onEdit={(tab, id) => open(tab, id)}
                onDelete={(tab, id, name) => setTarget({ kind: tab, id, name })}
            />
            {ready && manager && (
                <FinanceManager
                    key={`${manager}-${editId || "new"}`}
                    kind={manager}
                    initialTransactionType={transactionType}
                    onSaved={refreshAnalytics}
                    editId={editId}
                    onClose={() => setManager(null)}
                />
            )}
            <NetWorthBreakdownDialog
                open={ready && breakdownOpen}
                onOpenChange={setBreakdownOpen}
                bank={snapshot.bank}
                investments={snapshot.investments}
                debt={snapshot.debt}
                netWorth={snapshot.netWorth}
            />
            <DeleteModal open={ready && target !== null} onOpenChange={(value) => {
                if (!value && !deletion.isPending()) setTarget(null);
            }}
                title={`Delete ${target?.name || "item"}?`}
                description={error || "This action cannot be undone. Items with linked transactions cannot be removed."}
                isLoading={deletion.isPendingState}
                confirmText="Delete" onConfirm={remove} />
        </div>
    );
}
