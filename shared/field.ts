export const types = ['sos','missing','trip'] as const;
export type CaseType = typeof types[number];
export const nextStep = {
  submitted: ['assign','close'], assigned: ['acknowledge','escalate'], acknowledged: ['en-route','escalate'],
  'en-route': ['on-scene','escalate'], 'on-scene': ['resolve','escalate'], escalated: ['assign','close'],
  active: ['return'], returned: [], closed: [], resolved: []
} as const;
export type Stage = keyof typeof nextStep;
export const toStage: Record<string,Stage> = { assign:'assigned', acknowledge:'acknowledged','en-route':'en-route',
  'on-scene':'on-scene',resolve:'resolved',escalate:'escalated',close:'closed',return:'returned' };
export const observations = ['Access blocked','Additional support requested','Area checked','Contact established','Unable to confirm','Exercise complete'] as const;
export const landmarks = ['Main entrance','Shoreline','Parking area','Other / unknown'] as const;
export type FieldRow = { id:string; type:CaseType; stage:Stage; version:number; beachId:string; landmark:string;
  priority:string; departure?:string; due?:string; overdue:boolean; updated:string;
  point?:{lat:number; lng:number; at:string}; actions:string[]; history:{at:string; action:string; observation:string}[] };
export type Desk = { rows:FieldRow[]; reports:{category:string;status:string;createdAt:string}[]; truncated:boolean; role:string };
