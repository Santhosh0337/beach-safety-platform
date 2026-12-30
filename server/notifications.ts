import { createHash } from 'node:crypto';
import type { Db, Filter } from 'mongodb';
import { authorizedBeachIds, type UserAccess } from '../shared/access.js';
import type { UpdateItem } from '../shared/notifications.js';
import type { Job } from './field.js';

const day = 86400000;
const limit = 50;
type Receipt = { _id: string; acknowledged: Date; expires: Date };
const receipts = (db: Db) => db.collection<Receipt>('notifications');

export async function ensureIndexes(db: Db) {
  await receipts(db).createIndex({expires: 1}, {expireAfterSeconds: 0});
  await db.collection('field_exercises').createIndex({type: 1, stage: 1, due: -1});
  await db.collection('push_subscriptions').createIndex({expires: 1}, {expireAfterSeconds: 0});
}

export function scope(user: string, access: UserAccess) {
  const regional = {beachId: {$in: authorizedBeachIds(access)}};
  const exercises: Filter<Job> = access.role === 'authority' ? regional :
    access.role === 'lifeguard' ? {guard: user, type: {$in: ['sos','missing']}} : {owner: user};
  return {
    exercises,
    reports: access.role === 'authority' ? regional : {submittedBy: user},
    notices: access.role === 'authority' ? regional : {}
  };
}

export function update(user: string, kind: UpdateItem['kind'], source: string, beachId: string,
                       label: string, time: Date, urgent = false): UpdateItem {
  const at = time.toISOString();
  const id = createHash('sha256').update(JSON.stringify([user,kind,source,beachId,label,at])).digest('hex');
  return {id, kind, beachId, label, at, urgent, acknowledged: false};
}

export function exercise(user: string, row: Job, now: Date) {
  const late = row.type === 'trip' && row.stage === 'active' && row.due && row.due <= now;
  const stage = late ? 'overdue' : row.stage;
  const urgent = !!late || (row.type !== 'trip' && !['closed','resolved'].includes(stage));
  const item = update(user,'exercise',String(row._id),row.beachId,
    'Simulation · '+row.type.toUpperCase()+' · '+stage+' · #'+String(row._id).slice(-6), late ? row.due! : row.updated, urgent);
  return {...item, exerciseId: String(row._id)};
}

// Project current records on every read so reassignment, withdrawal and access changes
// do not leave readable copies in a historical inbox. Read due times even after downtime.
export async function feed(db: Db, user: string, access: UserAccess, now: Date) {
  const filters = scope(user, access);
  const since = new Date(+now - 30*day);
  const jobs = db.collection<Job>('field_exercises');
  const base = {...filters.exercises, purgeAt: {$gt:now}};
  const projection = {beachId:1,type:1,stage:1,updated:1,due:1};
  const [recent,late,reports,notices] = await Promise.all([
    jobs.find(base,{projection}).sort({updated:-1,_id:1}).limit(limit+1).toArray(),
    access.role === 'lifeguard' ? [] : jobs.find({...base,type:'trip',stage:'active',due:{$lte:now}},
      {projection}).sort({due:-1,_id:1}).limit(limit+1).toArray(),
    db.collection('hazard_reports').find({...filters.reports,updatedAt:{$gt:since}},
      {projection:{beachId:1,status:1,updatedAt:1}}).sort({updatedAt:-1,_id:1}).limit(limit+1).toArray(),
    db.collection('public_notices').find({...filters.notices,withdrawn:false,issued:{$lte:now},expires:{$gt:now}},
      {projection:{beachId:1,topic:1,issued:1}}).sort({issued:-1,_id:1}).limit(limit+1).toArray()
  ]);
  const rows = [
    ...[...late,...recent].map(row => exercise(user,row,now)),
    ...reports.map(r => update(user,'report',String(r._id),r.beachId,'Report · '+r.status+' · #'+String(r._id).slice(-6),r.updatedAt)),
    ...notices.map(n => update(user,'notice',String(n._id),n.beachId,'Public notice · '+n.topic,n.issued,
      ['Closure','Critical hazard'].includes(n.topic)))
  ];
  const unique = [...new Map(rows.map(r => [r.id,r])).values()];
  const items = unique.sort((a,b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0,limit);
  const seen = await receipts(db).find({_id:{$in:items.map(i=>i.id)}}).toArray();
  const ids = new Set(seen.map(r=>r._id));
  for (const item of items) item.acknowledged = ids.has(item.id);
  return {items, truncated: unique.length>limit, checked: now.toISOString()};
}

// Accept only the snapshot the browser saw, intersected with the current account scope.
export async function markRead(db:Db, items:UpdateItem[], ids:unknown, now:Date) {
  if (!Array.isArray(ids) || !ids.length || ids.length>limit ||
      !ids.every(id=>typeof id==='string' && /^[a-f0-9]{64}$/.test(id))) return false;
  const requested=new Set(ids);
  const changes=items.filter(i=>!i.acknowledged && requested.has(i.id));
  if(changes.length) await receipts(db).bulkWrite(changes.map(({id})=>({
    updateOne:{filter:{_id:id},update:{$setOnInsert:{acknowledged:now,expires:new Date(+now+31*day)}},upsert:true}
  })));
  return true;
}

export async function acknowledge(db: Db, items: UpdateItem[], id: string, now: Date) {
  if (!items.some(item=>item.id===id)) return false;
  await receipts(db).updateOne({_id:id},{$setOnInsert:{
    acknowledged:now, expires:new Date(+now+31*day)
  }},{upsert:true});
  return true;
}

// The marker is independent of the exercise version and never reopens a returned trip.
export async function markOverdue(db: Db, now: Date) {
  return db.collection('field_exercises').updateMany({
    type:'trip',stage:'active',due:{$lte:now},purgeAt:{$gt:now},overdueAt:{$exists:false}
  },[{$set:{overdueAt:'$due'}}]);
}
