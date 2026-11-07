import './helpers/register-typescript.mjs';
import 'dotenv/config';
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {PrismaMariaDb} from '@prisma/adapter-mariadb';

test('Goals & Habits foundation on guarded local MySQL',{skip:process.env.LIFEOS_TEST_MYSQL_GOALS_HABITS!=='1',timeout:60000},async t=>{
 const url=new URL(process.env.DATABASE_URL??'');assert.notEqual(process.env.NODE_ENV,'production');
 assert.ok(url.protocol==='mysql:'&&url.hostname==='localhost'&&(url.port||'3306')==='3306'&&url.pathname==='/lifeos'&&!url.search&&!url.hash,'Only localhost:3306/lifeos is permitted.');
 for(const {address}of await lookup('localhost',{all:true}))assert.ok(['127.0.0.1','::1'].includes(address));
 const {PrismaClient}=await import('../src/generated/prisma/client.ts');
 const {databaseAdapterOptions}=await import('../src/lib/server/database-config.ts');
 const {goalCreateSchema,goalUpdateSchema}=await import('../src/features/goals-habits/schemas/foundation-schema.ts');
 const {goalDto,habitPeriodDto}=await import('../src/features/goals-habits/server/foundation-dto.ts');
 const {calendarStorageDate:day}=await import('../src/features/goals-habits/utils/calendar.ts');
 const {planHabitChange,weekdaysToMask,assertPeriodTimeline,resolveHabitPeriod}=await import('../src/features/goals-habits/utils/habit-periods.ts');
 const {ownedVersionWhere,assertGoalAssociation}=await import('../src/features/goals-habits/utils/ownership.ts');
 const [writer,otherWriter]=[0,1].map(()=>new PrismaClient({adapter:new PrismaMariaDb(databaseAdapterOptions())}));
 const users=[];
 t.after(async()=>{try{for(const user of users){await writer.user.deleteMany({where:user});assert.equal(await writer.goal.count({where:{userId:user.id}}),0);assert.equal(await writer.habit.count({where:{userId:user.id}}),0);}}finally{await Promise.all([writer.$disconnect(),otherWriter.$disconnect()]);}});
 for(const name of ['Owner','Other owner']){const id='goals-habits-test-'+randomUUID(),email=id+'@example.invalid';await writer.user.create({data:{id,email,name}});users.push({id,email});}
 const [owner,other]=users.map(u=>u.id);
 const data=goalCreateSchema.parse({title:'Synthetic measurable goal',trackingType:'MEASURABLE',targetValue:'9999999999999999.99',currentValue:'9999999999999999.98',unit:'INR',targetDate:'2028-02-29'});
 const goal=await writer.goal.create({data:{...data,userId:owner,targetDate:day(data.targetDate)}});
 const milestoneGoal=await writer.goal.create({data:{userId:owner,title:'Milestone fixture',trackingType:'MILESTONE',milestones:{create:[{title:'One',position:0},{title:'Two',position:1,isCompleted:true}]}}});
 const habit=await writer.habit.create({data:{userId:owner,goalId:goal.id,name:'Synthetic weekly habit',periods:{create:{effectiveFrom:day('2026-11-02'),lifecycleState:'ACTIVE',frequencyType:'WEEKLY_TARGET',weeklyTarget:4}},completions:{create:{completedOn:day('2026-11-05')}}}});
 const current=async()=>{const row=await writer.habit.findUniqueOrThrow({where:{id:habit.id,userId:owner},include:{periods:{orderBy:[{effectiveFrom:'asc'},{createdAt:'asc'},{id:'asc'}]},completions:{orderBy:{completedOn:'asc'}}}});return {habitId:row.id,version:row.version,periods:row.periods.map(habitPeriodDto),completions:row.completions.map(c=>c.completedOn.toISOString())};};
 // Test-only plan application demonstrates the required owner/version transaction boundary.
 async function apply(client,plan,actor,{fail=false}={}){
  return client.$transaction(async tx=>{
   const changed=await tx.habit.updateMany({where:ownedVersionWhere(actor,plan.habitId,plan.expectedVersion),data:{version:{increment:1}}});
   if(changed.count!==1)throw Error('Concurrent or inaccessible habit');
   for(const close of plan.close){const result=await tx.habitPeriod.updateMany({where:{id:close.id,habitId:plan.habitId,effectiveTo:close.expectedEffectiveTo&&day(close.expectedEffectiveTo)},data:{effectiveTo:day(close.effectiveTo)}});assert.equal(result.count,1);}
   for(const item of plan.create)await tx.habitPeriod.create({data:{...item,habitId:plan.habitId,selectedWeekdays:weekdaysToMask(item.selectedWeekdays),effectiveFrom:day(item.effectiveFrom),effectiveTo:item.effectiveTo&&day(item.effectiveTo)}});
   assertPeriodTimeline((await tx.habitPeriod.findMany({where:{habitId:plan.habitId}})).map(habitPeriodDto));
   if(fail)await tx.habitCompletion.create({data:{habitId:plan.habitId,completedOn:day('2026-11-05')}});
  },{isolationLevel:'Serializable'});
 }
 await t.test('relations, DATE values, Decimal precision and public DTOs',async()=>{
  const read=await writer.goal.findUniqueOrThrow({where:{id:goal.id,userId:owner},include:{habits:true}});assert.equal(read.habits[0].id,habit.id);assert.equal(goalDto(read).targetValue,'9999999999999999.99');assert.equal(goalDto(read).currentValue,'9999999999999999.98');assert.equal(goalDto(read).targetDate,'2028-02-29');assert.equal('userId'in goalDto(read),false);
  assert.equal(await writer.goalMilestone.count({where:{goalId:milestoneGoal.id}}),2);
  await assert.rejects(writer.habit.create({data:{userId:owner,name:'Bad FK',goalId:'missing-'+randomUUID()}}),{code:'P2003'});
  await assert.rejects(writer.habitPeriod.create({data:{habitId:'missing-'+randomUUID(),effectiveFrom:day('2026-11-07'),lifecycleState:'ACTIVE',frequencyType:'DAILY'}}),{code:'P2003'});
  await assert.rejects(writer.habitCompletion.create({data:{habitId:'missing-'+randomUUID(),completedOn:day('2026-11-07')}}),{code:'P2003'});
  await assert.rejects(writer.goalMilestone.create({data:{goalId:'missing-'+randomUUID(),title:'Bad',position:0}}),{code:'P2003'});
 });
 await t.test('immutable update contract and SQL checks reject invalid configuration',async()=>{
  assert.throws(()=>goalUpdateSchema.parse({trackingType:'OUTCOME',expectedVersion:0}));
  assert.equal((await writer.goal.findUniqueOrThrow({where:{id:goal.id}})).trackingType,'MEASURABLE');
  for(const patch of [{frequencyType:'DAILY',weeklyTarget:1},{frequencyType:'SELECTED_DAYS',selectedWeekdays:0},{frequencyType:'SELECTED_DAYS',selectedWeekdays:128},{frequencyType:'WEEKLY_TARGET',weeklyTarget:0},{lifecycleState:'ARCHIVED',restoreState:null},{lifecycleState:'ACTIVE',restoreState:'PAUSED'},{effectiveTo:day('2026-10-01')}])await assert.rejects(writer.habitPeriod.create({data:{habitId:habit.id,effectiveFrom:day('2026-11-02'),lifecycleState:'ACTIVE',frequencyType:'DAILY',...patch}}));
  await assert.rejects(writer.goal.create({data:{userId:owner,title:'Bad target',trackingType:'MEASURABLE',currentValue:0,targetValue:0,unit:'books'}}));
 });
 await t.test('unique completions reject duplicate and concurrent same-day writes',async()=>{
  await assert.rejects(writer.habitCompletion.create({data:{habitId:habit.id,completedOn:day('2026-11-05')}}),{code:'P2002'});
  const results=await Promise.allSettled([writer,otherWriter].map(c=>c.habitCompletion.create({data:{habitId:habit.id,completedOn:day('2026-11-06')}})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(await writer.habitCompletion.count({where:{habitId:habit.id,completedOn:day('2026-11-06')}}),1);
 });
 await t.test('pending targets, pause, archive and restore are persisted atomically without completion changes',async()=>{
  const original=(await current()).completions;
  for(const change of [{action:'SCHEDULE',schedule:{frequencyType:'WEEKLY_TARGET',selectedWeekdays:[],weeklyTarget:2}},{action:'PAUSE'},{action:'ARCHIVE'},{action:'RESTORE'}]){const s=await current();await apply(writer,planHabitChange(s,change,'2026-11-07',s.version),owner);}
  const after=await current();assert.deepEqual(after.completions,original);assert.equal(resolveHabitPeriod(after.periods,'2026-11-07').lifecycleState,'PAUSED');assert.equal(resolveHabitPeriod(after.periods,'2026-11-09').lifecycleState,'PAUSED');assert.equal(resolveHabitPeriod(after.periods,'2026-11-09').weeklyTarget,2);assert.ok(after.periods.some(p=>p.effectiveFrom===p.effectiveTo));
 });
 await t.test('owner and version CAS prevent competing plans and rollback every coupled write on failure',async()=>{
  const s=await current(),resume=planHabitChange(s,{action:'RESUME'},'2026-11-07',s.version);
  await assert.rejects(apply(writer,resume,other));assert.deepEqual(await current(),s);
  const results=await Promise.allSettled([apply(writer,resume,owner),apply(otherWriter,planHabitChange(s,{action:'ARCHIVE'},'2026-11-07',s.version),owner)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  await assert.rejects(apply(writer,resume,owner));
  const before=await current(),active=resolveHabitPeriod(before.periods,'2026-11-07');
  const next=planHabitChange(before,{action:active.lifecycleState==='ARCHIVED'?'RESTORE':'ARCHIVE'},'2026-11-07',before.version);
  await assert.rejects(apply(writer,next,owner,{fail:true}));assert.deepEqual(await current(),before);
  await assert.rejects(writer.$transaction(async tx=>{const foreignGoal=await tx.goal.findUnique({where:{id:goal.id,userId:other}});assertGoalAssociation(other,goal.id,foreignGoal);await tx.habit.updateMany({where:{id:habit.id,userId:other},data:{goalId:goal.id}});},{isolationLevel:'Serializable'}));
 });
 await t.test('goal deletion cascades milestones and only detaches habits, preserving state and history',async()=>{
  const before=await writer.habit.findUniqueOrThrow({where:{id:habit.id},include:{periods:true,completions:true}});
  await writer.goal.deleteMany({where:{id:goal.id,userId:owner}});const after=await writer.habit.findUniqueOrThrow({where:{id:habit.id},include:{periods:true,completions:true}});
  assert.equal(after.goalId,null);assert.deepEqual({...after,goalId:before.goalId},before);
  await writer.goal.deleteMany({where:{id:milestoneGoal.id,userId:owner}});assert.equal(await writer.goalMilestone.count({where:{goalId:milestoneGoal.id}}),0);
 });
 await t.test('habit deletion removes periods and completions while leaving its goal unchanged',async()=>{
  const survivor=await writer.goal.create({data:{userId:owner,title:'Surviving goal',trackingType:'OUTCOME'}});
  await writer.habit.update({where:{id:habit.id},data:{goalId:survivor.id}});
  await writer.habit.deleteMany({where:{id:habit.id,userId:owner}});
  assert.equal(await writer.habitPeriod.count({where:{habitId:habit.id}}),0);assert.equal(await writer.habitCompletion.count({where:{habitId:habit.id}}),0);assert.deepEqual(await writer.goal.findUniqueOrThrow({where:{id:survivor.id}}),survivor);
 });
});
