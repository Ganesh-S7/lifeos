import './helpers/register-typescript.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync,readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
const root=new URL('../src/',import.meta.url),reactURL=import.meta.resolve('react');
const capture={};globalThis[Symbol.for('lifeos.finance-refinement')]=capture;
const ref="globalThis[Symbol.for('lifeos.finance-refinement')]";
registerHooks({resolve(specifier,context,next){
 let source;
 if(specifier==='react'&&context.parentURL?.startsWith('data:'))return next(specifier,{...context,parentURL:import.meta.url});
 if(specifier==='react'&&/\/(finance-cash-flow|category-breakdown-chart)\.tsx$/.test(context.parentURL??''))source=`export * from ${JSON.stringify(reactURL)};export function useState(value){return [typeof value==='boolean'?(${ref}.expanded??value):(${ref}.range??value),next=>{if(typeof next==='boolean')${ref}.expanded=next;else ${ref}.range=next;}];}`;
 else if(specifier==='@/features/dashboard/components/dashboard-history')source=`export function useWidgetResource(...args){${ref}.request=args;return ${ref}.resource;}`;
 else if(specifier==='@/components/ui/dialog')source="import React from 'react';"+['Dialog','DialogTrigger','DialogHeader','DialogTitle','DialogDescription'].map(name=>`export const ${name}=({children,...props})=>React.createElement('div',props,children);`).join('')+`export const DialogContent=({children,...props})=>${ref}.dialogOpen?React.createElement('div',{...props,role:'dialog'},children):null;`;
 else if(specifier==='next/link')source="import React from 'react';export default function Link({children,...props}){return React.createElement('a',props,children);}";
 else if(specifier==='@/components/ui')source=['button','card','skeleton','content-skeletons','load-error'].map(name=>`export * from ${JSON.stringify(new URL('components/ui/'+name+'.tsx',root).href)};`).join('\n');
 else if(specifier==='recharts')source="import React from 'react';"+['Area','AreaChart','Bar','CartesianGrid','ComposedChart','Legend','Line','ResponsiveContainer','Tooltip','XAxis','YAxis'].map(name=>`export function ${name}(props){(${ref}.${name}??=[]).push(props);return React.createElement('div',null,props.children);}`).join('\n');
 if(source)return{url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true};
 const file=specifier.startsWith('@/')?new URL(specifier.slice(2),root):specifier.startsWith('.')&&context.parentURL?.startsWith(root.href)?new URL(specifier,context.parentURL):null;
 if(file)for(const ext of ['.ts','.tsx','/index.ts','/index.tsx'])if(existsSync(new URL(file.href+ext)))return next(file.href+ext,context);
 return next(specifier,context);
},load(url,context,next){if(url.startsWith(root.href)&&url.endsWith('.tsx'))return{format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{fileName:new URL(url).pathname,compilerOptions:{jsx:4,module:99,target:ts.ScriptTarget.ES2022}}).outputText};return next(url,context);}});
const {FinanceCashFlow}=await import('../src/features/finance/components/overview/finance-cash-flow.tsx');
const {CategoryBreakdownChart}=await import('../src/features/finance/components/overview/category-breakdown-chart.tsx');
const {FinanceCharts}=await import('../src/features/finance/components/overview/finance-charts.tsx');
const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
const reset=()=>{for(const key of Object.keys(capture))delete capture[key];capture.resource={data:[],retry(){}};};
test('Cash Flow preserves historical, live and zero values and inserts nulls only for missing months',()=>{
 reset();const points=[{month:'2026-08',source:'historical',income:100.25,expenses:80,savings:20.25},{month:'2026-10',source:'historical',income:0,expenses:0,savings:0},{month:'2026-11',source:'live',income:50,expenses:60,savings:0}];capture.resource.data=points;
 const html=render(FinanceCashFlow,{owner:'fixture',revision:2});
 assert.deepEqual(capture.request,['financeTrend','fixture',2,true,'6M']);
 assert.deepEqual(capture.ComposedChart[0].data,[points[0],{month:'2026-09',source:null,income:null,expenses:null,savings:null},points[1],points[2]]);
 assert.equal(capture.Line[0].connectNulls,false);assert.equal(capture.Line[0].dataKey,'savings');assert.equal(capture.Bar.length,2);
 for(const range of ['3M','6M','1Y','2Y','3Y','All']){capture.range=range;render(FinanceCashFlow,{owner:'fixture',revision:3});assert.equal(capture.request[4],range);assert.equal(capture.request[2],3);assert.ok(html.includes(range));}
 const tooltip=capture.Tooltip[0].content;
 for(const point of points){const tip=renderToStaticMarkup(tooltip({active:true,label:point.month,payload:[{name:'Income',dataKey:'income',value:point.income,payload:point}]}));assert.ok(tip.includes(point.source==='historical'?'Historical snapshot':'Recorded transactions'));assert.ok(tip.includes(point.income===100.25?'100.25':point.income===0?'0.00':'50.00'));}
});
test('Cash Flow keeps loading, initial failure, empty and failed refresh states distinct',()=>{
 reset();capture.resource={retry(){}};assert.match(render(FinanceCashFlow,{}),/Loading|animate-pulse/);
 capture.resource.error='failed';assert.match(render(FinanceCashFlow,{}),/Unable to load cash flow/);
 capture.resource.data=[];assert.match(render(FinanceCashFlow,{}),/No income or expenses/);
 capture.resource.data=[{month:'2026-11',source:'live',income:0,expenses:0,savings:0}];assert.match(render(FinanceCashFlow,{}),/Saved results retained/);assert.ok(capture.ComposedChart);
});
test('ranked category preview stays at six while the bounded dialog retains every category',()=>{
 for(const count of [0,1,6,7,15,30,50]){
  reset();const data=Array.from({length:count},(_,i)=>({category:'Custom '+String(i).padStart(2,'0'),amount:(count-i)/10}));
  if(count>2){data[0]={category:'Rent',amount:1000};data[1]={category:'Groceries',amount:30};data[2]={category:'Food',amount:30};}
  const input=JSON.stringify(data);const html=render(CategoryBreakdownChart,{data:[...data].reverse()});
  assert.equal((html.match(/<li /g)||[]).length,Math.min(6,count));
  if(!count){assert.match(html,/No expenses recorded/);continue;}
  assert.ok(html.includes(`View all categories (${count})`));
  if(count>2){assert.ok(html.indexOf('Rent')<html.indexOf('Food'));assert.ok(html.indexOf('Food')<html.indexOf('Groceries'));assert.match(html,/lucide-house/);}
  capture.dialogOpen=true;const open=render(CategoryBreakdownChart,{data});
  const dialog=open.slice(open.indexOf('role="dialog"'));
  assert.equal((dialog.match(/<li /g)||[]).length,count);
  for(const item of data)assert.ok(dialog.includes(item.category));
  assert.match(open,/max-h-\[calc\(100dvh-2rem\)\]/);assert.match(open,/min-h-0 overflow-y-auto/);
  assert.match(dialog,/All spending category totals/);assert.match(dialog,/bg-primary/);
  assert.equal(JSON.stringify(data),input);
 }
 reset();const zero=render(CategoryBreakdownChart,{data:[{category:'Zero',amount:0}]});assert.doesNotMatch(zero,/NaN|Infinity/);
});

test('spending trends reuse mounted mobile panels and the separate desktop cards',()=>{
 const source=readFileSync(new URL('features/finance/components/overview/finance-overview.tsx',root),'utf8');
 assert.match(source,/<ChartSwitcher label="Spending trends"/);
 assert.match(source,/value: "by-category", label: "By category"/);
 assert.match(source,/value: "monthly-trend", label: "Monthly trend"/);
 assert.match(source,/grid-cols-1 items-stretch gap-4 xl:grid-cols-2/);
 assert.match(source,/<ChartPanel value="by-category" reserveSpace><CategoryBreakdownChart data=\{categories\}/);
 assert.match(source,/<ChartPanel value="monthly-trend" reserveSpace><OverviewCategoryTrend/);
 assert.equal((source.match(/<OverviewCategoryTrend/g)||[]).length,1);
 assert.equal((source.match(/<CategoryBreakdownChart/g)||[]).length,1);
});

test('net-worth history renders empty, single recorded value/date and multiple-point chart states',()=>{
 reset();const data=[{month:'Nov',income:0,expenses:0,netWorth:999}];const point={recordedAt:'2026-11-01T12:00:00Z',bank:100,investments:25,debt:5};
 assert.match(render(FinanceCharts,{data,today:new Date("2026-11-27T12:00:00Z"),positionHistory:[]}),/after the first snapshot/);
 const single=render(FinanceCharts,{data,today:new Date("2026-11-27T12:00:00Z"),positionHistory:[point]});assert.match(single,/120/);assert.match(single,/1 Nov 2026/);assert.match(single,/Another monthly snapshot/);assert.equal(capture.AreaChart,undefined);
 assert.match(render(FinanceCharts,{data,today:new Date("2026-11-27T12:00:00Z"),positionHistory:[point,{...point,recordedAt:"2026-11-02T12:00:00Z"}]}),/Another monthly snapshot/);
 render(FinanceCharts,{data,today:new Date("2026-11-27T12:00:00Z"),positionHistory:[{...point,recordedAt:'2026-10-01T12:00:00Z'},point]});assert.equal(capture.AreaChart.length,1);
});

test('Cash Flow tooltip inherits each series colour and keeps its month/source muted with the concise footer',()=>{
 reset();const point={month:'2026-11',source:'live',income:100.25,expenses:75.10,savings:25.15};capture.resource.data=[point];
 const html=render(FinanceCashFlow,{});
 const payload=[...capture.Bar,capture.Line[0]].map(series=>({dataKey:series.dataKey,name:series.name,value:point[series.dataKey],color:series.fill??series.stroke,payload:point}));
 const tooltip=renderToStaticMarkup(capture.Tooltip[0].content({active:true,label:point.month,payload}));
 for(const item of payload)assert.ok(tooltip.includes(`style="color:${item.color}"`));
 assert.match(tooltip,/text-text-secondary">November 2026/);
 assert.match(tooltip,/text-text-secondary">Recorded transactions/);
 assert.match(tooltip,/Income: ₹100.25/);assert.match(tooltip,/Expenses: ₹75.10/);assert.match(tooltip,/Savings: ₹25.15/);
 assert.ok(html.includes('Historical snapshots + live transactions · Transfers and investments excluded · Gaps indicate unavailable history.'));
 assert.match(html,/mt-3 text-xs text-text-muted/);
});

test('Finance Cash Flow adds extra spending only to qualifying tooltip months',()=>{
 for(const point of [{income:34800,expenses:35241,savings:0},{income:0,expenses:45,savings:0},{income:100,expenses:100,savings:0},{income:101,expenses:100,savings:1},{income:null,expenses:45,savings:0},{income:100,expenses:null,savings:0}]){
  reset();const month={month:'2026-11',source:'live',...point};capture.resource.data=[month];render(FinanceCashFlow,{});
  const html=renderToStaticMarkup(capture.Tooltip[0].content({active:true,label:month.month,payload:[{dataKey:'income',name:'Income',value:point.income,payload:month}]}));
  const expected=point.income!==null&&point.expenses!==null&&point.expenses>point.income&&point.savings===0;
  assert.equal(html.includes('Extra spending:'),expected);
  if(expected){assert.match(html,/color:var\(--chart-expenses\)/);assert.ok(html.includes(point.income===0?'Extra spending: ₹45':'Extra spending: ₹441'));}
 }
});
