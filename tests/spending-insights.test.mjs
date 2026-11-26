import './helpers/register-typescript.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const {extraSpending,foodAndGroceriesSpending}=await import('../src/features/finance/utils/spending-insights.ts');
const {viewerCalendarDate}=await import('../src/features/goals-habits/utils/calendar.ts');

for(const [name,point,expected] of [
 ['overspending',{income:34800,expenses:35241,savings:0},441],
 ['equal amounts',{income:100,expenses:100,savings:0},null],
 ['positive savings',{income:101,expenses:100,savings:1},null],
 ['genuine zero income',{income:0,expenses:45,savings:0},45],
 ['missing income',{expenses:45,savings:0},null],
 ['unavailable income',{income:null,expenses:45,savings:0},null],
 ['unavailable expenses',{income:0,expenses:null,savings:0},null],
 ['unavailable savings',{income:0,expenses:45,savings:null},null],
 ['nonzero savings',{income:0,expenses:45,savings:1},null],
 ['paise',{income:10.10,expenses:10.35,savings:0},0.25],
 ['nonfinite values',{income:NaN,expenses:45,savings:0},null],
])test(`extra spending: ${name}`,()=>{const before={...point};assert.equal(extraSpending(point),expected);assert.deepEqual(point,before);});
const tx=(category,amount,date='2026-11-01',type='expense')=>({id:'fixture',recordedAt:'2026-11-01T00:00:00Z',description:'Fixture',category,amount,date,type});
test('Food & Groceries uses normalized canonical names and the existing Grocery alias, through today only',()=>{
 const entries=[tx('Food',100),tx('  GROCERIES  ',60,'2026-11-02'),tx('grocery',40,'2026-11-03'),tx('Ｆｏｏｄ',12.34),tx('Rent',999),tx('Food',999,'2026-11-01','income'),tx('Groceries',999,'2026-11-01','transfer'),tx('Food',999,'2026-11-01','investment_purchase'),tx('Groceries',999,'2026-11-01','investment_sale'),tx('Food',999,'2026-10-31'),tx('Groceries',999,'2026-11-04')];
 assert.deepEqual(foodAndGroceriesSpending(entries,'2026-11-03'),{total:212.34,dailyAverage:70.78});
});
test('calendar average includes all zero-spending days and resets at month boundaries',()=>{
 const entries=[tx('Food',310,'2026-01-01'),tx('Food',29,'2024-02-01'),tx('Grocery',12,'2026-02-01')];
 assert.deepEqual(foodAndGroceriesSpending(entries,'2026-01-31'),{total:310,dailyAverage:10});
 assert.deepEqual(foodAndGroceriesSpending(entries,'2024-02-29'),{total:29,dailyAverage:1});
 assert.deepEqual(foodAndGroceriesSpending(entries,'2026-02-01'),{total:12,dailyAverage:12});
 assert.deepEqual(foodAndGroceriesSpending(entries,'2026-03-01'),{total:0,dailyAverage:0});
 assert.deepEqual(foodAndGroceriesSpending([],'2026-11-27'),{total:0,dailyAverage:0});
});
test('viewer-local month and elapsed days follow timezone boundaries rather than UTC or elapsed hours',()=>{
 const instant=new Date('2026-11-01T00:30:00Z');
 const entries=[tx('Food',310,'2026-10-01'),tx('Groceries',12,'2026-11-01')];
 assert.deepEqual(foodAndGroceriesSpending(entries,viewerCalendarDate('America/Los_Angeles',instant)),{total:310,dailyAverage:10});
 assert.deepEqual(foodAndGroceriesSpending(entries,viewerCalendarDate('Asia/Kolkata',instant)),{total:12,dailyAverage:12});
 const dstDate=viewerCalendarDate('America/Los_Angeles',new Date('2026-03-09T00:30:00Z'));
 assert.deepEqual(foodAndGroceriesSpending([tx('Food',80,'2026-03-01')],dstDate),{total:80,dailyAverage:10});
});
