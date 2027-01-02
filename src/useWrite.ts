import {useAuth} from '@clerk/react';
import {useState,useRef} from 'react';
import { API_BASE_URL } from './lib/apiBase';
export function useWrite(){
  const {getToken}=useAuth();
  const [message,set]=useState('');
  const [busy,setBusy]=useState(false);
  const [suggestion,suggest]=useState<{category:string;summary:string}|null>(null);
  const [failed,fail]=useState(false);
  const clear=()=>{set('');fail(false);suggest(null);};
  const lock=useRef(false);
  async function send(path:string, body:unknown,method='POST'){
    if(lock.current) return false;
    clear();lock.current=true;setBusy(true);set(path==='/api/assist'?'Waiting for Gemini…':'Saving…');
    try{
      const token=await getToken();
      if(!token){fail(true);set('Sign in again to save changes.');return false;}
      const response=await fetch((API_BASE_URL??'')+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(path==='/api/assist'?75000:22000)});
      if(response.status===401){fail(true);set('Your session expired. Sign in again.');return false;}
      if(response.status===429 && response.headers.has('Retry-After')){
        fail(true);set('Too many requests. Retry in '+response.headers.get('Retry-After')+' seconds.');return false;
      }
      const data=await response.json();
      if(!response.ok){fail(true);set(data.error||data.message||'Request failed. Refresh and retry.');return false;}
      if(path==='/api/assist'){
        if(!data.summary||!data.category) throw Error();
        suggest(data);set('');
      }else set('Saved.');
      return true;
    }catch{fail(true);set(path==='/api/assist'?'No response from the assistant. Review manually or retry later.':'Result unknown. Refresh before retrying.');return false;}
    finally{lock.current=false;setBusy(false);}
  }
  return {message,busy,send,failed,suggestion,clear};
}
