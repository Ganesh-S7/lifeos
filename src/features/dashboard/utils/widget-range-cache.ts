/** In-memory only, per mounted chart/owner. A save/retry revision, calendar-day
 * change or timezone change invalidates reuse; entries also expire after 60s.
 */
export class WidgetRangeCache<T> {
    private entries = new Map<string, { data: T; revision: string; savedAt: number }>();

    read(key: string, revision: string, now: number) {
        const entry = this.entries.get(key);
        return entry && entry.revision === revision && now >= entry.savedAt && now - entry.savedAt < 60_000
            ? entry : undefined;
    }

    write(key: string, data: T, revision: string, now: number) {
        this.entries.delete(key);
        this.entries.set(key, { data, revision, savedAt: now });
        if (this.entries.size > 12) this.entries.delete(this.entries.keys().next().value!);
    }
}

export const widgetRangeCacheKey = (owner: string, path: string, timeZone: string, today: string) =>
    JSON.stringify([owner, path, timeZone, today]);
