"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { compareValues } from "@/features/finance/utils/finance-comparisons";
import type { DashboardWidgets } from "../server/dashboard-widgets";
import type { DashboardSummary } from "../server/dashboard-summary";
import type { FinanceTrendRange } from "../types/finance-trend";
import { DashboardHeader } from "./dashboard-header";
import { viewerCalendarDate } from "@/features/goals-habits/utils/calendar";
import { WidgetRangeCache, widgetRangeCacheKey } from "../utils/widget-range-cache";

type Widget = keyof DashboardWidgets;
type Module = "finance" | "health";

function useDashboardResource<T>(path: string, owner: string | undefined, version: number, enabled = true, cacheRanges = false) {
    const [retryVersion, setRetryVersion] = useState(0);
    const [state, setState] = useState<{ path: string; data?: T; error?: string; revision: string }>();
    const revision = `${version}:${retryVersion}`;
    const cache = useRef(new WidgetRangeCache<T>());

    useEffect(() => {
        if (!owner || !enabled) return;
        const controller = new AbortController();
        const url = new URL(path, window.location.origin);
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        url.searchParams.set("timeZone", timeZone);
        const cacheKey = widgetRangeCacheKey(owner, path, timeZone, viewerCalendarDate(timeZone, new Date()));
        async function read() {
            try {
                const cached = cacheRanges ? cache.current.read(cacheKey, revision, Date.now()) : undefined;
                if (cached) {
                    await Promise.resolve();
                    if (!controller.signal.aborted) setState({ path, data: cached.data, revision });
                    return;
                }
                const response = await fetch(url.pathname + url.search, {
                    credentials: "same-origin", cache: "no-store", signal: controller.signal,
                });
                if (!response.ok) throw new Error("Widget request failed.");
                const data: T = await response.json();
                if (!controller.signal.aborted) {
                    if (cacheRanges) cache.current.write(cacheKey, data, revision, Date.now());
                    setState({ path, data, revision });
                }
            } catch {
                if (!controller.signal.aborted) setState((previous) => ({ path, data: previous?.path === path ? previous.data : undefined, error: "Unable to load this widget. Please try again.", revision }));
            }
        }
        void read();
        return () => controller.abort();
    }, [owner, enabled, path, revision, cacheRanges]);

    const current = state?.path === path ? state : undefined;
    return {
        data: current?.data, error: current?.revision === revision ? current.error : undefined,
        refreshing: Boolean(current?.data !== undefined && current.revision !== revision),
        retry: () => setRetryVersion((value) => value + 1),
    };
}

export function useWidgetResource<K extends Widget>(widget: K, owner: string | undefined, version: number, enabled = true, range?: FinanceTrendRange) {
    const ranged = widget === "financeTrend" || widget === "weightTrend";
    const rangeParam = ranged && range ? `&range=${range}` : "";
    return useDashboardResource<DashboardWidgets[K]>(`/api/dashboard/widgets?widget=${widget}${rangeParam}`, owner, version, enabled, ranged);
}

const HistoryContext = createContext<{
    owner?: string;
    versions: Record<Module, number>;
    finance: ReturnType<typeof useWidgetResource<"finance">>;
    measurements: ReturnType<typeof useWidgetResource<"measurements">>;
    summary: ReturnType<typeof useDashboardResource<DashboardSummary>>;
} | null>(null);

export function DashboardHistory({ children }: { children: ReactNode }) {
    const { data: session, isPending } = authClient.useSession();
    const owner = isPending ? undefined : session?.user.id;
    return <HistoryProvider key={owner ?? "signed-out"} owner={owner}>{children}</HistoryProvider>;
}

function HistoryProvider({ owner, children }: { owner?: string; children: ReactNode }) {
    const [versions, setVersions] = useState({ finance: 0, health: 0 });
    const finance = useWidgetResource("finance", owner, versions.finance);
    const measurements = useWidgetResource("measurements", owner, versions.health);
    const summary = useDashboardResource<DashboardSummary>("/api/dashboard", owner, versions.finance + versions.health);
    return <HistoryContext.Provider value={{ owner, versions, finance, measurements, summary }}>
        <DashboardHeader onQuickAddSaved={(module) => setVersions((current) => ({ ...current, [module]: current[module] + 1 }))} />
        {children}
    </HistoryContext.Provider>;
}

export function useDashboardSnapshot() {
    const context = useContext(HistoryContext);
    if (!context) throw new Error("Dashboard widgets require the dashboard provider.");
    return context;
}

export function useDashboardWidget<K extends Exclude<Widget, "finance" | "measurements">>(widget: K, module: Module, lazy = false, range?: FinanceTrendRange) {
    const { owner, versions } = useDashboardSnapshot();
    const anchor = useRef<HTMLDivElement>(null);
    const [nearViewport, setNearViewport] = useState(!lazy);

    useEffect(() => {
        if (nearViewport || !anchor.current) return;
        if (typeof IntersectionObserver === "undefined") {
            const timer = window.setTimeout(() => setNearViewport(true), 0);
            return () => window.clearTimeout(timer);
        }
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                observer.disconnect();
                setNearViewport(true);
            }
        }, { rootMargin: "160px 0px" });
        observer.observe(anchor.current);
        return () => observer.disconnect();
    }, [nearViewport]);

    return { ...useWidgetResource(widget, owner, versions[module], nearViewport, range), anchor };
}

export function financeDashboardComparison(data: DashboardWidgets["finance"] | undefined, key: "expenses" | "netCashFlow") {
    return compareValues(Number(data?.monthToDate[key] ?? 0), data ? Number(data.comparison.previous[key]) : null, key === "expenses");
}
