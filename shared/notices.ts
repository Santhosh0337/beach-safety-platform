export const topics=['Closure','Fishing restriction','Critical hazard','Advisory','Facility','Known hazard'] as const;
export interface Notice {id:string;topic:typeof topics[number];title:string;source:string;issued:string;expires:string}
export interface Coast {notices:Notice[]; history:{level:string;time:string;reasons:string[]}[];
  weather:{source?:'met.no';hourly?:boolean;wind:number;gust:number|null;time:string}|null}
export function noticeInput(b:Record<string,unknown>, now:number){
  const topic=topics.find(t=>t===b.topic);
  if(!topic||typeof b.title!=='string'||b.title.trim().length<5||b.title.length>150||typeof b.source!=='string'||b.source.length>400||
    typeof b.expires!=='string'||!(Date.parse(b.expires)>now&&Date.parse(b.expires)<=now+30*86400000)||b.confirm!==true) return;
  try{
    const url=new URL(b.source);
    if(url.protocol!=='https:'||url.username||url.password||url.port||!/(^|\.)(gov|nic)\.in$/.test(url.hostname)) return;
    return {topic,title:b.title.trim(),source:url.href,expires:new Date(b.expires)};
  }catch{return;}
}
