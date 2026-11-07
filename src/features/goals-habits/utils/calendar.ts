import { formatUtcDateValue } from "../../../lib/utils/date";

export type CalendarDate = string;

export function isCalendarDate(value: string): boolean {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= "1000-01-01" && value <= "9999-12-31" &&
        Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

export function requireCalendarDate(value: string): CalendarDate {
    if (!isCalendarDate(value)) throw new Error("Enter a real calendar date from year 1000 through 9999.");
    return value;
}

/** DATE storage/arithmetic encoding only, never a viewer-local instant. */
export function calendarStorageDate(value: CalendarDate): Date {
    return new Date(`${requireCalendarDate(value)}T00:00:00.000Z`);
}

export function calendarDateFromStorage(value: Date): CalendarDate {
    return requireCalendarDate(formatUtcDateValue(value));
}

export function addCalendarDays(value: CalendarDate, days: number): CalendarDate {
    if (!Number.isSafeInteger(days)) throw new Error("Days must be an integer.");
    const date = calendarStorageDate(value);
    date.setUTCDate(date.getUTCDate() + days);
    return calendarDateFromStorage(date);
}

export function isoWeekday(value: CalendarDate): number {
    return calendarStorageDate(value).getUTCDay() || 7;
}

export function mondayWeek(value: CalendarDate) {
    const start = addCalendarDays(value, 1 - isoWeekday(value));
    return { start, end: addCalendarDays(start, 6), endExclusive: addCalendarDays(start, 7) };
}

/** Always the following Monday, even if the supplied date is itself Monday. */
export function nextMonday(value: CalendarDate): CalendarDate {
    return addCalendarDays(value, 8 - isoWeekday(value));
}

export function isIanaTimeZone(value: string): boolean {
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) return false;
    try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
}

/** Existing LifeOS convention: only today's instant is interpreted in the viewer's zone. */
export function viewerCalendarDate(timeZone: string, now = new Date()): CalendarDate {
    if (!isIanaTimeZone(timeZone) || !Number.isFinite(now.getTime())) throw new Error("Use a valid IANA timezone and instant.");
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
    return requireCalendarDate(`${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`);
}

export function correctionWindow(date: CalendarDate, today: CalendarDate) {
    requireCalendarDate(date); requireCalendarDate(today);
    const allowed = date <= today && date >= addCalendarDays(today, -7);
    return { allowed, requiresConfirmation: allowed && date < today };
}

export function assertCorrectionAllowed(date: CalendarDate, today: CalendarDate, confirmed = false) {
    const window = correctionWindow(date, today);
    if (!window.allowed) throw new Error("Completion corrections are limited to today and the previous seven calendar days.");
    if (window.requiresConfirmation && !confirmed) throw new Error("Confirm the habit and past date before correcting its completion.");
}
