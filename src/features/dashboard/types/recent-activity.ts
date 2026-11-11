export type ActivityModule = "finance" | "health" | "career" | "goals" | "habits";
export type ActivityType = "income_recorded" | "expense_recorded" | "investment_purchase_recorded" | "investment_sale_recorded" |
    "transfer_recorded" | "health_log_recorded" | "application_created" | "application_status_changed" | "goal_created" | "habit_completed";

export interface DashboardActivity {
    id: string;
    module: ActivityModule;
    activityType: ActivityType;
    title: string;
    description: string;
    /** Recorded event instant in ISO format, or a calendar date when no instant exists. */
    eventDate: string;
    /** The transaction, Health log or habit's calendar date, independent of recording time. */
    calendarDate?: string;
    href?: string;
}

export function activityDestination(module: ActivityModule, activityType: ActivityType, recordId?: string) {
    const id = recordId?.trim();
    switch (module) {
        case "finance": return activityType === "expense_recorded" ? "/finance/expenses" : "/finance";
        case "health": return "/health";
        case "career": return id ? `/career/applications/${encodeURIComponent(id)}` : "/career";
        case "goals": return id ? `/goals-habits/goals/${encodeURIComponent(id)}` : "/goals-habits/goals";
        case "habits": return id ? `/goals-habits/habits/${encodeURIComponent(id)}` : "/goals-habits/habits";
    }
}

export function activityLink(activity: Pick<DashboardActivity, "module" | "activityType" | "href">) {
    const fallback = activityDestination(activity.module, activity.activityType);
    const href = activity.href;
    if (href === fallback) return href;
    const detailBase = activity.module === "career" ? "/career/applications" :
        activity.module === "goals" ? "/goals-habits/goals" : activity.module === "habits" ? "/goals-habits/habits" : undefined;
    if (detailBase && href?.startsWith(detailBase + "/") && /^[^/?#]+$/.test(href.slice(detailBase.length + 1))) return href;
    return fallback;
}
