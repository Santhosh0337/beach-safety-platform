import {expect,it,vi} from 'vitest';
const connect=vi.hoisted(()=>vi.fn());
vi.mock('mongodb',()=>({MongoClient:class {connect=connect;}}));
it('shares an in-flight connection and recovers after a transient failure',async()=>{
  vi.stubEnv('MONGODB_URI','mongodb://localhost');
  vi.stubEnv('MONGODB_DB_NAME','test');
  const close=vi.fn();
  try {
    const {getDb,closeMongoClient}=await import('../server/db/mongodb');
    expect(connect).not.toHaveBeenCalled();
    connect.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({db:()=>({}),close});
    await expect(getDb()).rejects.toThrow('offline');
    await Promise.all([getDb(),getDb()]);
    expect(connect).toHaveBeenCalledTimes(2);
    await closeMongoClient();
    expect(close).toHaveBeenCalledOnce();
  } finally {vi.unstubAllEnvs();}
});
