// Calendar strings stay calendar strings: only the viewer's current instant needs a timezone.
export function followUpToday(timeZone: string, now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)!.value;
    return `${value("year")}-${value("month")}-${value("day")}`;
}

export function followUpBucket(date: string, today: string) {
    return date < today ? "OVERDUE" : date === today ? "TODAY" : "UPCOMING";
}
