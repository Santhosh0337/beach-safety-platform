import type {VercelRequest,VercelResponse} from '@vercel/node';

export function origins(env = process.env) {
  const production = env.RENDER === 'true' || !!env.VERCEL || env.NODE_ENV === 'production';
  const allowed = new Set(['https://beach-safety-platform.vercel.app']);
  if (!production) allowed.add('http://localhost:5173');
  for (const raw of (env.CORS_ALLOWED_ORIGINS ?? '').split(',')) {
    try {
      const url = new URL(raw.trim());
      if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) continue;
      const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
      if (production && local) continue;
      if (url.protocol === 'https:' || (local && url.protocol === 'http:')) allowed.add(url.origin);
    } catch { /* Ignore malformed configuration. */ }
  }
  return [...allowed];
}

// Fixed windows per process. Never retain tokens, bodies or unbounded key sets.
export function budget(capacity=10000) {
  const slots=new Map<string,number>();
  let epoch=-1;
  return (key:string,limit:number,now=Date.now())=>{
    const minute=Math.floor(now/60000);
    if(minute!==epoch){slots.clear();epoch=minute;}
    const count=slots.get(key)??0;
    if(count>=limit || (!count && slots.size>=capacity)) return 60-Math.floor(now/1000)%60;
    slots.set(key,count+1);
    return 0;
  };
}

export function validJson(value:unknown,depth=0):boolean {
  if(depth>6) return false;
  if(Array.isArray(value)) return depth>0 && value.length<=100 && value.every(v=>validJson(v,depth+1));
  if(value!==null && typeof value==='object'){
    const entries=Object.entries(value);
    return Object.getPrototypeOf(value)===Object.prototype && entries.length<=64 &&
      entries.every(([k,v])=>/^[a-zA-Z][a-zA-Z0-9_]*$/.test(k) &&
        k!=='constructor' && k!=='prototype' && validJson(v,depth+1));
  }
  return depth>0 && (value===null || typeof value==='boolean' || typeof value==='string' || Number.isFinite(value));
}

const accountBudget=budget();
export function allowWrite(req:VercelRequest,res:VercelResponse,user:string,group:string){
  if(req.method!=='POST' && req.method!=='PATCH') return true;
  const delay=accountBudget(group+':'+user,group==='admin'?12:group==='assist'?6:group==='reports'?20:60);
  if(delay){
    res.setHeader('Retry-After',String(delay));
    res.status(429).json({error:'Too many requests. Retry in '+delay+' seconds.'});
    return false;
  }
  if(req.body!==undefined && (!validJson(req.body) || Buffer.byteLength(JSON.stringify(req.body))>32768)){
    res.status(400).json({error:'Invalid request body'});
    return false;
  }
  return true;
}
