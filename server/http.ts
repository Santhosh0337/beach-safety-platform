import express,{type Express,type ErrorRequestHandler} from 'express';
import {budget,origins,validJson} from './policy.js';

export function protect(app:Express){
  app.disable('x-powered-by');
  app.enable('strict routing');
  app.enable('case sensitive routing');
  // Render terminates the public connection at its reverse proxy.
  if(process.env.RENDER==='true') app.set('trust proxy',1);
  const allowed=origins();
  const take=budget();
  app.use((req,res,next)=>{
    res.set({
      'X-Content-Type-Options':'nosniff',
      'X-Frame-Options':'DENY',
      'Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",
      'Cache-Control':'private, no-store'
    });
    res.vary('Origin');
    const origin=req.get('Origin');
    if(origin && !allowed.includes(origin)){
      res.status(403).json({error:'Origin not allowed'});return;
    }
    if(origin) res.set({
      'Access-Control-Allow-Origin':origin,
      'Access-Control-Allow-Headers':'Content-Type, Authorization',
      'Access-Control-Allow-Methods':'GET, HEAD, POST, PATCH, OPTIONS',
      'Access-Control-Expose-Headers':'Retry-After',
      'Access-Control-Max-Age':'600'
    });
    if(req.method==='OPTIONS'){res.status(204).end();return;}
    if(req.url.length>2048){res.status(414).json({error:'Request URL too long'});return;}
    const params=new URLSearchParams(req.url.split('?').slice(1).join('?'));
    if(params.size>12 || new Set(params.keys()).size!==params.size){
      res.status(400).json({error:'Invalid query parameters'});return;
    }
    const write=['POST','PATCH'].includes(req.method);
    const key=req.ip??'unknown';
    const retry=take((write?'write:':'read:')+key,write?120:600);
    if(retry){
      res.set('Retry-After',String(retry)).status(429).json({error:'Too many requests. Retry in '+retry+' seconds.'});return;
    }
    if(write && !req.is('application/json')){
      res.status(415).json({error:'Send a JSON object'});return;
    }
    next();
  });
  app.use(express.json({limit:32768,inflate:false}));
  app.use((req,res,next)=>{
    if(['POST','PATCH'].includes(req.method) && !validJson(req.body)){
      res.status(400).json({error:'Invalid request body'});return;
    }
    next();
  });
}

export const safeError:ErrorRequestHandler=(error,req,res,next)=>{
  if(res.headersSent){next(error);return;}
  const status=error?.status;
  if(status===413 || status===415 || status===400){
    res.status(status).json({error:status===413?'Request too large':status===415?'Unsupported encoding':'Invalid request body'});
    return;
  }
  console.error('API request failed',req.method);
  res.status(500).json({error:'Internal server error'});
};
