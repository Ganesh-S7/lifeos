import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import test from "node:test";
const { viewerCalendarDate } = await import("../src/features/goals-habits/utils/calendar.ts");
const { completionBlock, habitCalendarDays, habitMonthBounds, shiftHabitMonth } = await import("../src/features/goals-habits/utils/habit-tracking.ts");

const period = (fields = {}) => ({
    id: "period", effectiveFrom: "2026-10-20", effectiveTo: null, lifecycleState: "ACTIVE",
    frequencyType: "DAILY", selectedWeekdays: [], weeklyTarget: null, restoreState: null, ...fields,
});
const get = (days, date) => days.find((day) => day.date === date);

test("month bounds handle leap days, year rollover, and supported limits", () => {
    assert.deepEqual(habitMonthBounds("2028-02"), { first: "2028-02-01", last: "2028-02-29", days: 29 });
    assert.equal(habitMonthBounds("9999-12").last, "9999-12-31");
    assert.equal(shiftHabitMonth("2026-12", 1), "2027-01");
    assert.equal(shiftHabitMonth("1000-01", -1), null);
    assert.equal(shiftHabitMonth("9999-12", 1), null);
});

test("calendar uses viewer-local today and the inclusive seven-day window", () => {
    const instant = new Date("2026-11-05T20:00:00Z");
    const today = viewerCalendarDate("Asia/Kolkata", instant);
    assert.equal(today, "2026-11-06");
    const data = habitCalendarDays("2026-10", today, [period()], ["2026-10-30", "2026-10-29"]);
    assert.equal(data.length, 31);
    assert.deepEqual(get(data, "2026-10-30"), { date: "2026-10-30", state: "COMPLETED", action: "UNDO", quotaReached: false });
    assert.equal(get(data, "2026-10-29").action, null);
    const earlierToday = viewerCalendarDate("UTC", instant);
    const november = habitCalendarDays("2026-11", earlierToday, [period()], ["2026-11-06"]);
    assert.equal(get(november, "2026-11-06").state, "FUTURE");
    assert.equal(get(november, "2026-11-05").action, "COMPLETE");
});

test("selected days, paused and archived periods, and same-day snapshots resolve per date", () => {
    const data = habitCalendarDays("2026-11", "2026-11-07", [
        period({ effectiveTo: "2026-11-02" }),
        period({ id: "selected", effectiveFrom: "2026-11-02", effectiveTo: "2026-11-05", frequencyType: "SELECTED_DAYS", selectedWeekdays: [1] }),
        period({ id: "snapshot", effectiveFrom: "2026-11-05", effectiveTo: "2026-11-05" }),
        period({ id: "paused", effectiveFrom: "2026-11-05", effectiveTo: "2026-11-06", lifecycleState: "PAUSED" }),
        period({ id: "archived", effectiveFrom: "2026-11-06", lifecycleState: "ARCHIVED", restoreState: "PAUSED" }),
    ], ["2026-11-06"]);
    assert.equal(get(data, "2026-11-02").action, "COMPLETE");
    assert.equal(get(data, "2026-11-03").state, "UNSCHEDULED");
    assert.equal(get(data, "2026-11-05").state, "PAUSED");
    assert.equal(get(data, "2026-11-06").action, "UNDO");
    assert.equal(get(data, "2026-11-07").state, "ARCHIVED");
    assert.equal(get(data, "2026-11-07").action, null);
});

test("weekly quota counts actual dates across the month boundary, and undo restores eligibility", () => {
    const weekly = period({ frequencyType: "WEEKLY_TARGET", weeklyTarget: 2 });
    const dates = ["2026-10-25", "2026-10-29", "2026-11-01"];
    assert.equal(completionBlock(weekly, "2026-10-30", dates), "WEEKLY_TARGET_REACHED");
    assert.equal(completionBlock(weekly, "2026-11-02", dates), null);
    const before = habitCalendarDays("2026-10", "2026-11-01", [weekly], dates);
    assert.deepEqual(get(before, "2026-10-30"), { date: "2026-10-30", state: "FLEXIBLE", action: null, quotaReached: true });
    const after = habitCalendarDays("2026-10", "2026-11-01", [weekly], dates.slice(0, 2));
    assert.equal(get(after, "2026-10-30").action, "COMPLETE");
});
