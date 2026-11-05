const formatters = new Map<string, Intl.DateTimeFormat>();

export function isValidIanaTimeZone(value: string): boolean {
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) return false;
    try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

/** Wall-clock fields in an explicit zone, independent of the browser/server zone. */
export function interviewLocalTime(instant: string | Date, timeZone: string): string {
    let formatter = formatters.get(timeZone);
    if (!formatter) {
        formatter = new Intl.DateTimeFormat("en-CA", {
            timeZone, year: "numeric", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23",
        });
        formatters.set(timeZone, formatter);
    }
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(({ type, value }) => [type, value]));
    return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${parts.fractionalSecond}`;
}

/** A DST gap has no candidates. A repeated clock time has two candidates. */
export function possibleInterviewInstants(local: string, timeZone: string): string[] {
    if (!isValidIanaTimeZone(timeZone)) throw new Error("Enter a valid IANA timezone.");
    const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(local);
    if (!match) return [];
    const canonical = `${match[1]}:${match[2] ?? "00"}.${(match[3] ?? "").padEnd(3, "0")}`;
    // The Z here is only an arithmetic representation of clock fields, never the saved instant.
    const clock = Date.parse(canonical + "Z");
    if (!Number.isFinite(clock) || canonical < "1000" || new Date(clock).toISOString() !== canonical + "Z") return [];
    const offsets = new Set<number>();
    for (let hours = -48; hours <= 48; hours += 6) {
        const sample = clock + hours * 3_600_000;
        offsets.add(Date.parse(interviewLocalTime(new Date(sample), timeZone) + "Z") - sample);
    }
    const candidates = [...offsets].map((offset) => clock - offset).filter((value) =>
        value >= Date.parse("1000-01-01T00:00:00Z") && value <= Date.parse("9999-12-31T23:59:59.999Z") &&
        interviewLocalTime(new Date(value), timeZone) === canonical);
    return [...new Set(candidates)].sort((a, b) => a - b).map((value) => new Date(value).toISOString());
}

/** First instant of a local calendar day, including days whose clocks skip midnight. */
export function interviewDayStart(day: string, timeZone: string): Date {
    const clock = Date.parse(day + "T00:00:00Z");
    const targetDay = Number(day.replaceAll("-", ""));
    let low = clock - 36 * 3_600_000;
    let high = clock + 36 * 3_600_000;
    while (high - low > 1) {
        const middle = Math.floor((low + high) / 2);
        const localDay = Number(interviewLocalTime(new Date(middle), timeZone).split("T")[0].replaceAll("-", ""));
        if (localDay < targetDay) low = middle;
        else high = middle;
    }
    return new Date(high);
}

export function nextInterviewDay(day: string): string {
    const date = new Date(day + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
}

export function formatInterviewTime(instant: string, timeZone: string): string {
    return new Intl.DateTimeFormat("en-IN", {
        timeZone, dateStyle: "medium", timeStyle: "short",
    }).format(new Date(instant));
}

export function interviewOffsetLabel(instant: string, timeZone: string): string {
    const parts = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" }).formatToParts(new Date(instant));
    return parts.find(({ type }) => type === "timeZoneName")!.value.replace("GMT", "UTC");
}
