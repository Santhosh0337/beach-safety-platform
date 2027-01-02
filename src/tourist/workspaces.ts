import type {UserRole} from '../../shared/access';

export type Panel = 'conditions'|'map'|'help'|'create'|'exercises'|'info'|'history'|'alerts';
type Workspace = {title:string; links:[Panel,string][]};
export const workspaces: Record<UserRole,Workspace> = {
  tourist: {title:'Visitor dashboard',links:[
    ['conditions','Beach conditions'],['map','Safety map'],['info','Local notices'],
    ['help','Report a hazard'],['exercises','My requests'],['create','SOS simulation']
  ]},
  fisherman: {title:'Fisherman dashboard',links:[
    ['exercises','Active trip & return'],['create','Register trip'],['conditions','Fishing conditions'],
    ['info','Restrictions & wind'],['history','Trip history'],['map','Safety map'],['help','Report a hazard']
  ]},
  lifeguard: {title:'Lifeguard dashboard',links:[
    ['exercises','Assigned cases'],['alerts','Priority alerts'],['history','Case history'],
    ['map','Safety map'],['conditions','Conditions'],['info','Local notices'],['help','Report a hazard']
  ]},
  authority: {title:'Authority field view',links:[
    ['exercises','Manage incidents'],['alerts','Priority alerts'],['conditions','Conditions'],
    ['info','Local notices'],['map','Safety map'],['help','Report a hazard']
  ]}
};
export function resolvePanel(role:UserRole, hash:string):Panel {
  const links=workspaces[role].links;
  return links.find(([key])=>key===hash.slice(1))?.[0] ?? (hash==='#overview'?'conditions':links[0][0]);
}
