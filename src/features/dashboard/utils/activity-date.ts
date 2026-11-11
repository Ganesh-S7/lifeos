import { formatDateDisplay } from "../../../lib/utils/date";
import { viewerCalendarDate } from "../../goals-habits/utils/calendar";
import type { DashboardActivity } from "../types/recent-activity";

const dateOnly = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export function formatActivityDate(value: string, timeZone: string) {
    return dateOnly(value) ? formatDateDisplay(value) : new Intl.DateTimeFormat("en-IN", {
        timeZone, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
    }).format(new Date(value));
}

export function latestActivities(activities: DashboardActivity[], timeZone: string) {
    const key = (value: string) => dateOnly(value) ? value : viewerCalendarDate(timeZone, new Date(value));
    return [...activities].sort((a, b) => {
        const day = key(b.eventDate).localeCompare(key(a.eventDate));
        if (day) return day;
        // Timestamped entries come first on a shared day. Date-only entries have no invented time.
        const kind = Number(dateOnly(a.eventDate)) - Number(dateOnly(b.eventDate));
        if (kind) return kind;
        const time = dateOnly(a.eventDate) ? 0 : Date.parse(b.eventDate) - Date.parse(a.eventDate);
        return time || b.id.localeCompare(a.id);
    }).slice(0, 5);
}
