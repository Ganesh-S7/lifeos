import './helpers/register-typescript.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const calendar=await import('../src/features/goals-habits/utils/calendar.ts');
const decimal=await import('../src/features/goals-habits/utils/decimal.ts');
const schemas=await import('../src/features/goals-habits/schemas/foundation-schema.ts');
const periods=await import('../src/features/goals-habits/utils/habit-periods.ts');
const progress=await import('../src/features/goals-habits/utils/habit-progress.ts');
const {goalProgress}=await import('../src/features/goals-habits/utils/goal-progress.ts');
const ownership=await import('../src/features/goals-habits/utils/ownership.ts');
const dto=await import('../src/features/goals-habits/server/foundation-dto.ts');
let serial=0;
const config=(frequencyType='DAILY',extra={})=>({lifecycleState:'ACTIVE',frequencyType,selectedWeekdays:[],weeklyTarget:frequencyType==='WEEKLY_TARGET'?4:null,restoreState:null,...extra});
const period=(from='2026-11-02',to=null,cfg=config())=>({id:`period-${serial++}`,effectiveFrom:from,effectiveTo:to,...cfg});
const state=(ps=[period()])=>({habitId:'habit',version:0,periods:ps});
function evolve(before,change,date,version=before.version){
 const plan=periods.planHabitChange(before,change,date,version);
 assert.equal(plan.habitId,before.habitId);assert.equal(plan.expectedVersion,before.version);
 assert.equal(new Set(plan.close.map(c=>c.id)).size,plan.close.length);
 const after={...before,version:before.version+(plan.close.length||plan.create.length?1:0),periods:[...before.periods.map(p=>({...p,effectiveTo:plan.close.find(c=>c.id===p.id)?.effectiveTo??p.effectiveTo})),...plan.create.map(p=>({...p,id:`period-${serial++}`}))]};
 periods.assertPeriodTimeline(after.periods);
 for(const p of before.periods)assert.deepEqual(periods.configuration(after.periods.find(q=>q.id===p.id)),periods.configuration(p));
 return after;
}

test('calendar validation, leap/year boundaries and DATE storage are independent of host timezone',()=>{
 for(const invalid of ['2026-02-29','2026-04-31','2026-13-01','0999-01-01','10000-01-01','2026-01-01T00:00:00Z','2026-1-1'])assert.equal(calendar.isCalendarDate(invalid),false,invalid);
 assert.equal(calendar.addCalendarDays('2028-02-28',1),'2028-02-29');assert.equal(calendar.addCalendarDays('2028-02-29',1),'2028-03-01');
 assert.equal(calendar.addCalendarDays('2026-12-31',1),'2027-01-01');assert.equal(calendar.addCalendarDays('2027-01-01',-1),'2026-12-31');
 assert.equal(calendar.calendarDateFromStorage(calendar.calendarStorageDate('2028-02-29')),'2028-02-29');
 assert.throws(()=>calendar.addCalendarDays('2026-01-01',0.5));
});
test('Monday to Sunday boundaries and next Monday include year rollover',()=>{
 assert.deepEqual(calendar.mondayWeek('2027-01-01'),{start:'2026-12-28',end:'2027-01-03',endExclusive:'2027-01-04'});
 for(let i=0;i<7;i++){const d=calendar.addCalendarDays('2026-11-02',i);assert.equal(calendar.mondayWeek(d).start,'2026-11-02');assert.equal(calendar.isoWeekday(d),i+1);assert.equal(calendar.nextMonday(d),'2026-11-09');}
});
test('viewer IANA dates handle Kolkata/UTC and DST without rewriting stored dates',()=>{
 const instant=new Date('2026-11-05T18:30:00Z');assert.equal(calendar.viewerCalendarDate('Asia/Kolkata',instant),'2026-11-06');assert.equal(calendar.viewerCalendarDate('UTC',instant),'2026-11-05');
 for(const instant of ['2026-03-08T06:59:00Z','2026-03-08T07:01:00Z'])assert.equal(calendar.viewerCalendarDate('America/New_York',new Date(instant)),'2026-03-08');
 assert.equal(calendar.calendarDateFromStorage(new Date('2026-11-05T00:00:00Z')),'2026-11-05');assert.throws(()=>calendar.viewerCalendarDate('Mars/Olympus'));
 assert.equal(calendar.isIanaTimeZone('+05:30'),false);assert.equal(calendar.isIanaTimeZone('Asia/Calcutta'),true);
});
test('completion and undo correction window includes exactly today plus seven previous days',()=>{
 assert.deepEqual(calendar.correctionWindow('2026-11-07','2026-11-07'),{allowed:true,requiresConfirmation:false});
 assert.deepEqual(calendar.correctionWindow('2026-10-31','2026-11-07'),{allowed:true,requiresConfirmation:true});
 assert.equal(calendar.correctionWindow('2026-10-30','2026-11-07').allowed,false);assert.equal(calendar.correctionWindow('2026-11-08','2026-11-07').allowed,false);
 assert.throws(()=>calendar.assertCorrectionAllowed('2026-10-31','2026-11-07'));calendar.assertCorrectionAllowed('2026-10-31','2026-11-07',true);calendar.assertCorrectionAllowed('2026-11-07','2026-11-07');
 assert.throws(()=>calendar.assertCorrectionAllowed('2026-10-30','2026-11-07',true));
});
test('strict contracts reject ownership, unknown fields, type edits and wrong tracking fields',()=>{
 const simple={title:'Learn',trackingType:'OUTCOME'};assert.equal(schemas.goalCreateSchema.parse(simple).status,'NOT_STARTED');
 for(const field of ['userId','id','version','createdAt','unknown'])assert.equal(schemas.goalCreateSchema.safeParse({...simple,[field]:'injected'}).success,false);
 for(const trackingType of ['OUTCOME','MILESTONE'])assert.equal(schemas.goalCreateSchema.safeParse({title:'Goal',trackingType,currentValue:'1'}).success,false);
 assert.equal(schemas.goalUpdateSchema.safeParse({trackingType:'OUTCOME',expectedVersion:0}).success,false);
 assert.throws(()=>schemas.validateGoalUpdate('OUTCOME',{currentValue:'1',expectedVersion:0}));
 assert.equal(schemas.validateGoalUpdate('MEASURABLE',{currentValue:'1',expectedVersion:0}).currentValue,'1');
 const create=schemas.goalCreateSchema.parse({title:'Save',trackingType:'MEASURABLE',targetValue:'100',unit:'INR'});assert.equal(create.currentValue,'0');
 for(const targetValue of ['0','0.00','-1','1.001'])assert.equal(schemas.goalCreateSchema.safeParse({...create,targetValue}).success,false);
 const habit={name:'Read',schedule:{frequencyType:'DAILY'}};assert.equal(schemas.habitCreateSchema.safeParse(habit).success,true);
 for(const field of ['userId','lifecycleState','version','periods'])assert.equal(schemas.habitCreateSchema.safeParse({...habit,[field]:'injected'}).success,false);
 assert.equal(schemas.habitCreateSchema.safeParse({...habit,schedule:{frequencyType:'DAILY',userId:'foreign'}}).success,false);
 assert.equal(schemas.completionCorrectionSchema.safeParse({timeZone:'UTC',userId:'foreign'}).success,false);
 assert.equal(schemas.confirmedDeleteSchema.safeParse({confirmDelete:false,expectedVersion:0}).success,false);
 assert.equal(schemas.milestoneOrderSchema.safeParse({milestoneIds:['a','a'],expectedVersion:0}).success,false);
});
test('frequency configuration and weekday mask are valid and unambiguous',()=>{
 for(const schedule of [{frequencyType:'DAILY',selectedWeekdays:[1]},{frequencyType:'DAILY',weeklyTarget:2},{frequencyType:'SELECTED_DAYS',selectedWeekdays:[]},{frequencyType:'SELECTED_DAYS',selectedWeekdays:[1,1]},{frequencyType:'SELECTED_DAYS',selectedWeekdays:[0]},{frequencyType:'WEEKLY_TARGET',weeklyTarget:0},{frequencyType:'WEEKLY_TARGET',weeklyTarget:8},{frequencyType:'WEEKLY_TARGET',weeklyTarget:2,selectedWeekdays:[1]}])assert.equal(schemas.habitScheduleSchema.safeParse(schedule).success,false,JSON.stringify(schedule));
 assert.deepEqual(schemas.habitScheduleSchema.parse({frequencyType:'SELECTED_DAYS',selectedWeekdays:[7,1,3]}).selectedWeekdays,[1,3,7]);
 assert.equal(periods.weekdaysToMask([1,3,7]),69);assert.deepEqual(periods.weekdaysFromMask(69),[1,3,7]);assert.throws(()=>periods.weekdaysFromMask(128));
 assert.equal(schemas.habitConfigurationSchema.safeParse(config('DAILY',{lifecycleState:'ARCHIVED'})).success,false);
 assert.equal(schemas.habitConfigurationSchema.safeParse(config('DAILY',{restoreState:'ACTIVE'})).success,false);
});
test('half-open resolution excludes zero snapshots and rejects overlaps or reversed boundaries',()=>{
 const ps=[period('2026-11-01','2026-11-03'),period('2026-11-03','2026-11-03'),period('2026-11-03',null,config('DAILY',{lifecycleState:'PAUSED'}))];
 assert.equal(periods.resolveHabitPeriod(ps,'2026-11-02').id,ps[0].id);assert.equal(periods.resolveHabitPeriod(ps,'2026-11-03').id,ps[2].id);assert.equal(periods.resolveHabitPeriod(ps,'2026-10-31'),null);
 assert.throws(()=>periods.assertPeriodTimeline([period('2026-11-01',null),period('2026-11-02',null)]),/overlap/);
 assert.throws(()=>periods.assertPeriodTimeline([period('2026-11-03','2026-11-01')]));
 assert.throws(()=>periods.assertPeriodTimeline([ps[0],ps[0]]));
});
test('same-day pause, resume, archive and restore preserve every configuration and completions',()=>{
 let s=state([period('2026-11-07')]);const initial=s.periods[0],completions=Object.freeze(['2026-11-07']);
 for(const action of ['PAUSE','RESUME','ARCHIVE','RESTORE'])s=evolve(s,{action},'2026-11-07');
 assert.equal(s.periods.length,5);assert.equal(s.periods.filter(periods.isZeroLength).length,4);assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-07').lifecycleState,'ACTIVE');
 assert.deepEqual(completions,['2026-11-07']);assert.equal(initial.effectiveTo,null);assert.throws(()=>periods.planHabitChange(s,{action:'PAUSE'},'2026-11-07',0),/Concurrent/);
 assert.equal(periods.habitStartDate(s.periods),'2026-11-07');assert.equal(periods.habitStartDate([]),null);
 assert.equal(progress.eligibleForToday([],[],'2026-11-07'),false);
});
test('pending weekly-target requests replace snapshots, cancel cleanly and wait until next Monday',()=>{
 let s=state([period('2026-11-02',null,config('WEEKLY_TARGET'))]);
 for(const target of [2,3,5])s=evolve(s,{action:'SCHEDULE',schedule:{frequencyType:'WEEKLY_TARGET',selectedWeekdays:[],weeklyTarget:target}},'2026-11-05');
 assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-08').weeklyTarget,4);assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-09').weeklyTarget,5);assert.equal(s.periods.filter(periods.isZeroLength).length,2);
 s=evolve(s,{action:'SCHEDULE',schedule:{frequencyType:'WEEKLY_TARGET',selectedWeekdays:[],weeklyTarget:4}},'2026-11-06');
 assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-10').weeklyTarget,4);
 const unchanged=periods.planHabitChange(s,{action:'SCHEDULE',schedule:{frequencyType:'WEEKLY_TARGET',selectedWeekdays:[],weeklyTarget:4}},'2026-11-07',s.version);assert.equal(unchanged.create.length,0);
});
for(const actions of [['PAUSE'],['ARCHIVE'],['PAUSE','ARCHIVE'],['PAUSE','RESUME'],['ARCHIVE','RESTORE'],['PAUSE','ARCHIVE','RESTORE'],['PAUSE','ARCHIVE','RESTORE','RESUME']])test(`pending Monday target preserves lifecycle across ${actions.join('/')}`,()=>{
 let s=state([period('2026-11-02',null,config('WEEKLY_TARGET'))]);s=evolve(s,{action:'SCHEDULE',schedule:{frequencyType:'WEEKLY_TARGET',selectedWeekdays:[],weeklyTarget:2}},'2026-11-04');
 for(const action of actions)s=evolve(s,{action},'2026-11-05');
 const today=periods.resolveHabitPeriod(s.periods,'2026-11-05'),monday=periods.resolveHabitPeriod(s.periods,'2026-11-09');
 assert.equal(today.weeklyTarget,4);assert.equal(monday.weeklyTarget,2);assert.equal(monday.lifecycleState,today.lifecycleState);assert.equal(monday.restoreState,today.restoreState);
 if(actions.at(-1)==='RESTORE'&&actions[0]==='PAUSE')assert.equal(today.lifecycleState,'PAUSED');
});
test('frequency changes cancel pending Monday targets, retain archived restore state and historical schedules',()=>{
 let s=state([period('2026-11-02',null,config('WEEKLY_TARGET'))]);s=evolve(s,{action:'SCHEDULE',schedule:{frequencyType:'WEEKLY_TARGET',selectedWeekdays:[],weeklyTarget:2}},'2026-11-04');s=evolve(s,{action:'ARCHIVE'},'2026-11-05');
 s=evolve(s,{action:'SCHEDULE',schedule:{frequencyType:'SELECTED_DAYS',selectedWeekdays:[1,3,5],weeklyTarget:null}},'2026-11-06');
 assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-04').frequencyType,'WEEKLY_TARGET');assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-09').frequencyType,'SELECTED_DAYS');assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-09').lifecycleState,'ARCHIVED');
 s=evolve(s,{action:'RESTORE'},'2026-11-08');assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-09').lifecycleState,'ACTIVE');assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-09').weeklyTarget,null);
});
test('Monday changes wait a full week and restoration after Monday uses the new applicable target',()=>{
 let s=state([period('2026-11-02',null,config('WEEKLY_TARGET'))]);s=evolve(s,{action:'SCHEDULE',schedule:{frequencyType:'WEEKLY_TARGET',selectedWeekdays:[],weeklyTarget:2}},'2026-11-02');s=evolve(s,{action:'ARCHIVE'},'2026-11-06');
 assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-08').weeklyTarget,4);assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-09').weeklyTarget,2);s=evolve(s,{action:'RESTORE'},'2026-11-10');assert.equal(periods.resolveHabitPeriod(s.periods,'2026-11-10').weeklyTarget,2);
});
test('daily and selected weekday denominators use historical schedules, creation and inactive periods',()=>{
 const ps=[period('2026-11-04','2026-11-05'),period('2026-11-05','2026-11-06',config('DAILY',{lifecycleState:'PAUSED'})),period('2026-11-06','2026-11-07',config('SELECTED_DAYS',{selectedWeekdays:[5]})),period('2026-11-07',null,config('DAILY',{lifecycleState:'ARCHIVED',restoreState:'ACTIVE'}))];
 assert.deepEqual(progress.scheduledWeekProgress(ps,['2026-11-04','2026-11-05','2026-11-06'],'2026-11-07','2026-11-04'),{completed:2,total:2});
 assert.equal(progress.frequencyEligible(config('SELECTED_DAYS',{selectedWeekdays:[1,3,5]}),'2026-11-07'),false);
 assert.equal(progress.frequencyEligible(config('DAILY',{lifecycleState:'PAUSED'}),'2026-11-07'),false);
 assert.deepEqual(progress.scheduledWeekProgress([period('2026-11-04')],[],'2026-11-07','2026-11-04'),{completed:0,total:5});
});
test('weekly targets are not prorated; quota counts distinct days and preserves raw over-target history',()=>{
 const p=period('2026-11-05',null,config('WEEKLY_TARGET',{weeklyTarget:4}));
 assert.deepEqual(progress.weeklyTargetProgress(['2026-11-05','2026-11-05'],'2026-11-07',4),{completed:1,actual:1,target:4,remaining:3,targetAchieved:false,canAddCompletion:true});
 assert.equal(progress.eligibleForToday([p],['2026-11-05'],'2026-11-07','2026-11-05'),true);
 assert.equal(progress.weeklyTargetProgress(['2026-11-02','2026-11-03','2026-11-04'],'2026-11-07',2).actual,3);
 assert.equal(progress.weeklyTargetProgress(['2026-11-05'],'2026-11-07',4).target,4);
 assert.equal(progress.eligibleForToday([period('2026-11-02',null,config('WEEKLY_TARGET',{weeklyTarget:2}))],['2026-11-02','2026-11-03'],'2026-11-07','2026-11-02'),false);
 assert.equal(progress.eligibleForToday([period('2026-11-02',null,config('WEEKLY_TARGET',{weeklyTarget:2}))],['2026-11-02','2026-11-07'],'2026-11-07','2026-11-02'),true);
 assert.equal(progress.eligibleForToday([period('2026-11-02',null,config('WEEKLY_TARGET',{lifecycleState:'PAUSED'}))],['2026-11-07'],'2026-11-07','2026-11-02'),false);
});
test('partial-week pauses and switching to a weekly target keep the full weekly quota',()=>{
 let s=state([period('2026-11-02')]);
 s=evolve(s,{action:'PAUSE'},'2026-11-03');s=evolve(s,{action:'RESUME'},'2026-11-05');
 s=evolve(s,{action:'SCHEDULE',schedule:{frequencyType:'WEEKLY_TARGET',selectedWeekdays:[],weeklyTarget:4}},'2026-11-05');
 const active=periods.resolveHabitPeriod(s.periods,'2026-11-07');assert.equal(active.frequencyType,'WEEKLY_TARGET');
 assert.deepEqual(progress.weeklyTargetProgress(['2026-11-02','2026-11-05'],'2026-11-07',active.weeklyTarget),{completed:2,actual:2,target:4,remaining:2,targetAchieved:false,canAddCompletion:true});
 assert.deepEqual(progress.scheduledWeekProgress(s.periods,['2026-11-02','2026-11-03','2026-11-05'],'2026-11-07','2026-11-02'),{completed:1,total:1});
});
test('goal progress uses exact decimals, preserves over-target values and never changes status',()=>{
 for(const invalid of [1,'-1','1e2','1.001','NaN','10000000000000000','01','+1'])assert.equal(decimal.isMeasurableDecimal(invalid),false);
 assert.equal(decimal.decimalMinorUnits('9999999999999999.99'),999999999999999999n);assert.equal(decimal.normalizedDecimal('0.1'),'0.10');
 const goal=Object.freeze({trackingType:'MEASURABLE',currentValue:'150.01',targetValue:'100',status:'NOT_STARTED'});
 assert.deepEqual(goalProgress(goal),{percentage:'150.01',visualPercent:100});assert.equal(goal.currentValue,'150.01');assert.equal(goal.status,'NOT_STARTED');
 assert.deepEqual(goalProgress({trackingType:'MEASURABLE',currentValue:'0.1',targetValue:'0.3'}),{percentage:'33.33',visualPercent:33.33});
 assert.deepEqual(goalProgress({trackingType:'OUTCOME'}),{percentage:null,visualPercent:null});assert.deepEqual(goalProgress({trackingType:'MILESTONE'}),{percentage:null,visualPercent:null});assert.deepEqual(goalProgress({trackingType:'MILESTONE'},{completed:2,total:3}),{percentage:'66.66',visualPercent:66.66});
 assert.throws(()=>goalProgress({trackingType:'MEASURABLE',targetValue:'0'}));assert.throws(()=>goalProgress({trackingType:'MILESTONE'},{completed:2,total:1}));
});
test('ownership/version preconditions reject foreign associations and DTOs do not expose owners',()=>{
 assert.throws(()=>ownership.assertGoalAssociation('owner','goal',{id:'goal',userId:'foreign'}));assert.throws(()=>ownership.assertOwnedRecord(null,'owner','missing'));
 ownership.assertGoalAssociation('owner','goal',{id:'goal',userId:'owner'});ownership.assertGoalAssociation('owner',null,null);
 assert.deepEqual(ownership.ownedVersionWhere('owner','habit',3),{id:'habit',userId:'owner',version:3});assert.throws(()=>ownership.ownedVersionWhere('owner','habit',-1));
 const now=new Date('2026-11-07T00:00:00Z');const row={id:'habit',userId:'owner',goalId:null,name:'Read',description:null,category:null,version:0,createdAt:now,updatedAt:now};assert.equal('userId'in dto.habitDto(row),false);
 const p=dto.habitPeriodDto({id:'p',habitId:'habit',...config('SELECTED_DAYS',{selectedWeekdays:69}),effectiveFrom:now,effectiveTo:null,createdAt:now});assert.deepEqual(p.selectedWeekdays,[1,3,7]);assert.equal(p.effectiveFrom,'2026-11-07');
 assert.equal(schemas.overviewQuerySchema.safeParse({days:'15',timeZone:'UTC'}).success,false);
});
