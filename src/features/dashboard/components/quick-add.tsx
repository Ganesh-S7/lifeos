"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Banknote, HeartPulse, Plus, ReceiptText } from "lucide-react";
import {
    Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, LoadError, Skeleton, SkeletonRegion,
} from "@/components/ui";
import { notify } from "@/lib/notifications";
import { formatDateValue } from "@/lib/utils/date";
import { AddExpenseDialog } from "@/features/finance/components/expenses/add-expense-dialog";
import { FinanceManager } from "@/features/finance/components/overview/finance-manager";
import type { ExpenseFormValues } from "@/features/finance/schemas/expense-schema";
import { financeActions, useFinance } from "@/features/finance/store/finance-store";
import { expenseToTransaction } from "@/features/finance/utils/expense-transactions";
import { HealthLogDialog } from "@/features/health/components/health-log-dialog";
import { useDashboardHealth } from "../hooks/use-dashboard-health";

type Action = "income" | "expense" | "health";
export type QuickAddSelection = { kind: Action; opener: HTMLElement | null };

export function QuickAdd({ selection, onSelect, onSaved, disabled }: {
    selection: QuickAddSelection | null;
    onSelect: (selection: QuickAddSelection | null) => void;
    onSaved?: (module: "finance" | "health") => void;
    disabled?: boolean;
}) {
    const trigger = useRef<HTMLButtonElement>(null);
    const opening = useRef(false);
    const saved = useRef(false);
    const [menuOpen, setMenuOpen] = useState(false);

    function select(kind: Action) {
        opening.current = true;
        onSelect({ kind, opener: trigger.current });
        setMenuOpen(false);
    }

    function close() {
        const opener = saved.current ? trigger.current : selection?.opener;
        saved.current = false;
        onSelect(null);
        requestAnimationFrame(() => {
            if (opener?.isConnected) opener.focus();
            else trigger.current?.focus();
        });
    }

    function refreshAfterSave() {
        saved.current = true;
        if (selection) onSaved?.(selection.kind === "health" ? "health" : "finance");
    }

    return <>
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger asChild>
                <Button ref={trigger} disabled={disabled} className="min-h-11 shrink-0">
                    <Plus className="size-4" aria-hidden="true" /> Quick add
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56" onCloseAutoFocus={(event) => {
                if (opening.current) { event.preventDefault(); opening.current = false; }
            }}>
                <DropdownMenuItem className="min-h-11" onSelect={() => select("expense")}>
                    <ReceiptText className="size-4" aria-hidden="true" /> Add Expense
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" onSelect={() => select("health")}>
                    <HeartPulse className="size-4" aria-hidden="true" /> Log Health
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" onSelect={() => select("income")}>
                    <Banknote className="size-4" aria-hidden="true" /> Add Income
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
        {selection?.kind === "health" && <HealthQuickAdd close={close} onSaved={refreshAfterSave} />}
        {selection && selection.kind !== "health" && <FinanceQuickAdd key={selection.kind} kind={selection.kind} close={close} onSaved={refreshAfterSave} />}
    </>;
}

function QuickAddLoading({ name, error, retry, close }: { name: string; error?: string; retry: () => void; close: () => void }) {
    return <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
        <DialogContent>
            <DialogHeader>
                <DialogTitle>{name}</DialogTitle>
                <DialogDescription>Preparing the form with your existing records.</DialogDescription>
            </DialogHeader>
            {error ? <LoadError message={error} onRetry={retry} /> :
                <SkeletonRegion label={`Loading ${name}`}><Skeleton className="mt-4 h-12" /></SkeletonRegion>}
        </DialogContent>
    </Dialog>;
}

export function FinanceQuickAdd({ kind, close, onSaved }: { kind: "income" | "expense"; close: () => void; onSaved: () => void }) {
    const finance = useFinance();
    const [expenseError, setExpenseError] = useState("");
    if (!finance.ready) return <QuickAddLoading name={kind === "income" ? "Add income" : "Add expense"}
        error={finance.loadError ? "Unable to load your Finance data." : undefined} retry={finance.retry} close={close} />;

    if (kind === "income") {
        if (finance.data.accounts.length) return <FinanceManager kind="transaction" onClose={close} onSaved={onSaved} />;
        return <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Add a bank account first</DialogTitle>
                    <DialogDescription>Income needs a registered bank account. Create one in Finance, then return to Quick add.</DialogDescription>
                </DialogHeader>
                <Link href="/finance" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline" onClick={close}>Open Finance</Link>
            </DialogContent>
        </Dialog>;
    }

    async function saveExpense(values: ExpenseFormValues) {
        try {
            await financeActions.saveTransaction(expenseToTransaction({
                amount: values.amount, merchant: values.merchant, category: values.category,
                account: values.account, date: formatDateValue(values.date), note: values.note || undefined,
            }));
            setExpenseError("");
            notify.success("Expense saved.");
            onSaved();
            return true;
        } catch (cause) {
            setExpenseError(cause instanceof Error ? cause.message : "Could not save expense.");
            notify.error("Unable to save this expense.", { description: "Review the form and account balance, then try again." });
            return false;
        }
    }

    return <AddExpenseDialog open accounts={finance.data.accounts.map(({ name, id }) => ({ label: name, value: id }))}
        error={expenseError} onSubmit={saveExpense} onOpenChange={(open) => { if (!open) close(); }} />;
}

function HealthQuickAdd({ close, onSaved }: { close: () => void; onSaved: () => void }) {
    const health = useDashboardHealth();
    if (!health.ready) return <QuickAddLoading name="Log Health"
        error={health.failed ? "Unable to load your Health data." : undefined} retry={health.retry} close={close} />;
    return <HealthLogDialog open onSaved={onSaved} onOpenChange={(open) => { if (!open) close(); }} />;
}
