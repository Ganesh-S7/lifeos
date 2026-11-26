import "./helpers/register-typescript.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Decimal } from "@prisma/client/runtime/client";
import { financeTrendRanges } from "../src/features/dashboard/types/finance-trend.ts";

const { readFinanceTrend } = await import("../src/features/dashboard/server/finance-trend.ts");
const data = JSON.parse(readFileSync(new URL("../src/features/finance/monthly/server/historical-data.json", import.meta.url)));
const snapshot = (month, income = "34800.00", total = "31200.00") => ({ month, income: new Decimal(income),
    total: new Decimal(total), categories: data[0].categories.map(({ name }) => ({ name, amount: name === "Invest" ? 1000 : name === "Rent" ? 30200 : 0 })) });
const ledger = (month, income, expenses) => ({ month, income: new Decimal(income), expenses: new Decimal(expenses) });

function client(snapshots = [], totals = []) {
    return {
        monthlyFinanceSnapshot: { async findMany({ where: { userId, month } }) {
            assert.equal(userId, "fixture-owner");
            return snapshots.filter((row) => row.month < month.lt && (!month.gte || row.month >= month.gte));
        } },
        async $queryRaw(_sql, income, expense, owner, start, today, ...types) {
            assert.deepEqual([income, expense, owner, ...types], ["income", "expense", "fixture-owner", "income", "expense"]);
            return totals.filter((row) => row.month >= start.slice(0, 7) && row.month <= today.slice(0, 7));
        },
    };
}

test("all six ranges return only recorded months within their window across year boundaries", async () => {
    const months = ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"];
    const db = client(months.slice(0, 3).map((month) => snapshot(month)),
        months.slice(3).map((month) => ledger(month, "100.00", "20.00")));
    for (const range of financeTrendRanges) {
        const points = await readFinanceTrend(db, "fixture-owner", "2027-01-01", range);
        assert.deepEqual(points.map(({ month }) => month), range === "3M" ? months.slice(-3) : months);
    }
    assert.deepEqual(await readFinanceTrend(db, "fixture-owner", "2027-01-01"),
        await readFinanceTrend(db, "fixture-owner", "2027-01-01", "6M"));
});

test("historical values exclude the explicit Invest allocation and preserve missing versus recorded zero", async () => {
    const actual = data.find(({ month }) => month === "2026-07");
    const zero = { ...snapshot("2026-09", "0.00", "0.00"), categories: data[0].categories.map(({ name }) => ({ name, amount: 0 })) };
    const invalid = { ...snapshot("2026-10"), categories: [{ name: "Rent", amount: 31200 }] };
    const db = client([
        { ...actual, income: new Decimal(actual.income), total: new Decimal(actual.total) }, zero, invalid,
    ], [ledger("2026-11", "100.10", "120.30")]);
    const points = await readFinanceTrend(db, "fixture-owner", "2026-11-09", "All");
    const expenses = actual.total - actual.categories.find(({ name }) => name === "Invest").amount;
    assert.deepEqual(points, [
        { month: "2026-07", source: "historical", income: actual.income, expenses, savings: Math.max(0, actual.income - expenses) },
        { month: "2026-09", source: "historical", income: 0, expenses: 0, savings: 0 },
        { month: "2026-10", source: "historical", income: 34800, expenses: null, savings: null },
        { month: "2026-11", source: "live", income: 100.10, expenses: 120.30, savings: 0 },
    ]);
});

test("long ranges preserve explicit live zeroes, investment allocations and empty months", async () => {
    const db = client([snapshot("2026-10")], [ledger("2026-11", "0.00", "0.00"), ledger("2026-12", "34800.00", "30200.00")]);
    const expected = [
        { month: "2026-10", source: "historical", income: 34800, expenses: 30200, savings: 4600 },
        { month: "2026-11", source: "live", income: 0, expenses: 0, savings: 0 },
        { month: "2026-12", source: "live", income: 34800, expenses: 30200, savings: 4600 },
    ];
    for (const range of ["3Y", "All"]) {
        assert.deepEqual(await readFinanceTrend(db, "fixture-owner", "2027-01-01", range), expected);
        assert.deepEqual(await readFinanceTrend(client(), "fixture-owner", "2027-01-01", range), []);
    }
});

test("source cutoff prevents partial historical ledger overlap and live-month snapshots from double counting", async () => {
    const db = client([snapshot("2026-09"), snapshot("2026-10"), snapshot("2026-11")], [
        ledger("2026-09", "1.00", "2.00"), ledger("2026-10", "3.00", "4.00"), ledger("2026-11", "500.00", "100.00"),
    ]);
    const points = await readFinanceTrend(db, "fixture-owner", "2026-11-09", "6M");
    assert.deepEqual(points.map(({month, source, income, expenses}) => ({month, source, income, expenses})), [
        {month:"2026-09", source:"historical", income:34800, expenses:30200},
        {month:"2026-10", source:"historical", income:34800, expenses:30200},
        {month:"2026-11", source:"live", income:500, expenses:100},
    ]);
});

test("live aggregation is owner-scoped, bounded through viewer-local today and excludes transfers and investment types", async () => {
    const today="2026-11-01";
    const db=client();
    db.$queryRaw=async (sql,...parameters)=>{
        assert.deepEqual(parameters,["income","expense","fixture-owner","2026-11-01",today,"income","expense"]);
        assert.match(sql.join('?'),/date >= \? AND date <= \?/);
        assert.match(sql.join('?'),/type IN \(\?, \?\)/);
        return [ledger("2026-11","0.00","12.34")];
    };
    assert.deepEqual(await readFinanceTrend(db,"fixture-owner",today,"3M"),[{month:"2026-11",source:"live",income:0,expenses:12.34,savings:0}]);
});
