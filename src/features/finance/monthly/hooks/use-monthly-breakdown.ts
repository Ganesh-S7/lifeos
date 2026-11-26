"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useFinance } from "../../store/finance-store";
import { subscribeDashboardClock } from "@/features/dashboard/utils/dashboard-clock";
import { loadMonthlyBreakdown } from "../api";
import { browserMonth, buildMonthlyRows } from "../calculations";
import type { MonthlyBreakdownData } from "../contracts";

const serverMonth = () => null;

/** One owner-scoped historical read per mounted consumer. Live rows reuse the Finance store. */
export function useMonthlyBreakdown() {
    const finance = useFinance();
    const currentMonth = useSyncExternalStore(subscribeDashboardClock, browserMonth, serverMonth);
    const [data, setData] = useState<MonthlyBreakdownData | null>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!finance.ready || !finance.userId) return;
        const controller = new AbortController();
        void loadMonthlyBreakdown(controller.signal).then((response) => {
            if (!controller.signal.aborted) setData(response);
        }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
        return () => controller.abort();
    }, [finance.ready, finance.userId, attempt]);

    const retry = () => { setData(null); setFailed(false); setAttempt((value) => value + 1); };
    const rows = data && currentMonth ? buildMonthlyRows(data, finance.data.transactions, currentMonth) : [];
    return { finance, currentMonth, data, setData, failed, retry, rows };
}
