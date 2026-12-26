import 'dotenv/config';
import { BEACHES } from '../shared/geo/beaches.js';
import { getDb, closeMongoClient } from '../server/db/mongodb.js';

async function main(){
  if(process.env.MONGODB_DB_NAME!=='beach_safety_phase11b_test') throw Error('Test database only');
  const db=await getDb();
  const points=db.collection<{_id:string;location:{type:'Point';coordinates:number[]};accuracy:string}>('beach_reference_points');
  const beaches=BEACHES.filter(b=>b.active);
  await points.bulkWrite(beaches.map(b=>({updateOne:{filter:{_id:b.id},update:{$set:{
    location:{type:'Point' as const,coordinates:[b.lng,b.lat]},accuracy:b.locationAccuracy}},upsert:true}})));
  await points.createIndex({location:'2dsphere'});
  await db.collection('assessment_history').createIndex({'assessment.beachId':1,time:-1});
  await db.collection('field_exercises').createIndex({beachId:1,updated:-1});
  await db.collection('public_notices').createIndex({beachId:1,withdrawn:1,expires:1});
  console.log('Indexed beach reference points:',beaches.length);
}
main().catch(()=>{console.error('Index setup failed. Check test database and access.');process.exitCode=1;}).finally(closeMongoClient);
