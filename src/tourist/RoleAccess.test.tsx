import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { TouristPage } from './TouristPage';
import { DashboardLinks, Dashboards } from '../landing/Dashboards';
import { Hero } from '../landing/Hero';
import { FieldDesk } from '../FieldDesk';
import { riskLabels } from '../../shared/riskLabels';
import { RISK_STATES } from '../landing/content';
import { ZONE_LEVEL_LABEL } from '../../shared/geo/zones';

const { auth, read, selection } = vi.hoisted(() => ({
  auth: vi.fn(), read: vi.fn(), selection: vi.fn(),
}));
vi.mock('@clerk/react', () => ({
  useAuth: auth,
  SignInButton: ({children,forceRedirectUrl}:{children:ReactNode;forceRedirectUrl:string}) =>
    <div data-return={forceRedirectUrl}>{children}</div>,
}));
vi.mock('./useResource', () => ({useResource:read}));
vi.mock('../features/geo/useBeachSelection', () => ({useBeachSelection:selection}));
vi.mock('../components/ocean/OceanWaves', () => ({OceanWaves:()=>null}));
vi.mock('./TouristTopBar', () => ({TouristTopBar:()=>null}));
vi.mock('./BeachView', () => ({BeachView:()=> <div>Workspace mounted</div>}));

function profile(role:string,userId='one') {
  read.mockReturnValue({state:{kind:'ok',data:{role,userId}},reload:vi.fn()});
}
beforeEach(()=>{
  const location={hash:''};
  vi.stubGlobal('location',location);
  vi.stubGlobal('window',{location});
  auth.mockReturnValue({isLoaded:true,isSignedIn:true,userId:'one',sessionId:'s'});
  selection.mockReturnValue({selection:{stateCode:'TN',beachId:'marina-chennai'}});
  profile('tourist');
});
afterEach(()=>vi.unstubAllGlobals());

for (const requested of ['fisherman','lifeguard'] as const) {
  const render=()=>renderToStaticMarkup(<TouristPage requested={requested}/>);
  it(`shows the ${requested} destination in the dashboard dropdown`,()=>{
    expect(renderToStaticMarkup(<DashboardLinks/>)).toContain('href="/'+requested+'"');
  });
  it(`keeps the ${requested} destination through sign-in`,()=>{
    auth.mockReturnValue({isLoaded:true,isSignedIn:false});
    expect(render()).toContain('data-return="/'+requested+'"');
  });
  it(`rejects every mismatched account on the ${requested} route`,()=>{
    for(const role of ['tourist','fisherman','lifeguard','authority']){
      if(role===requested) continue;
      profile(role);
      const html=render();
      expect(html).toContain('access required');
      expect(html).toContain('>'+role[0].toUpperCase()+role.slice(1)+'</strong>');
      expect(html).not.toContain('Workspace mounted');
      expect(html).toContain('href="/'+(role==='authority'?'dashboard':role)+'"');
    }
  });
  it(`shows the ${requested} workspace for a matching role`,()=>{
    profile(requested);
    const html=render();
    expect(html).toContain('Workspace mounted');
    expect(html).toContain(requested==='fisherman'?'Active trip &amp; return':'Assigned cases');
  });
  it(`does not open ${requested} with another session’s profile or failed lookup`,()=>{
    profile(requested,'two');
    expect(render()).toContain('couldn’t verify');
    read.mockReturnValue({state:{kind:'error'},reload:vi.fn()});
    expect(render()).toContain('couldn’t verify');
    auth.mockReturnValue({isLoaded:false});
    expect(render()).toContain('Checking dashboard access');
  });
}
it('hides beach-specific controls until a beach is selected',()=>{
  selection.mockReturnValue({selection:{stateCode:'DL',beachId:null}});
  const html=renderToStaticMarkup(<TouristPage/>);
  expect(html).toContain('No beach selected');
  for(const label of ['Change beach','Modelled forecast','SOS simulation','Workspace mounted'])
    expect(html).not.toContain(label);
});
it('distinguishes signed-out simulations and tracking',()=>{
  auth.mockReturnValue({isLoaded:true,isSignedIn:false});
  expect(renderToStaticMarkup(<FieldDesk beachId="a" mode="create"/>)).toContain('practise an SOS simulation');
  expect(renderToStaticMarkup(<FieldDesk beachId="a" mode="all"/>)).toContain('track your requests');
});
it('matches the landing page scale to the map legend',()=>{
  expect(ZONE_LEVEL_LABEL).toEqual(riskLabels);
  for(const item of RISK_STATES)
    expect(item.tag).toBe(riskLabels[item.id as keyof typeof riskLabels].toUpperCase());
});

it('keeps three primary navigation choices in the hero',()=>{
  const hero=renderToStaticMarkup(<Hero/>);
  expect(hero.match(/<a /g)).toHaveLength(3);
  for(const href of ['/tourist#beaches','#platform','#roles']) expect(hero).toContain('href="'+href+'"');
});
it('starts collapsed and waits to request role data until opened',()=>{
  read.mockClear();
  const html=renderToStaticMarkup(<Dashboards onOpen={()=>{}}/>);
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain('Dashboards');
  expect(read).not.toHaveBeenCalled();
});
it('offers public beach conditions and three gated links without a profile',()=>{
  const html=renderToStaticMarkup(<DashboardLinks/>);
  expect(html).toContain('href="/tourist#conditions"');
  expect(html.match(/Assigned role required/g)).toHaveLength(3);
  expect(html).not.toContain('Your role');
});
for(const role of ['tourist','fisherman','lifeguard','authority'] as const){
  it('highlights only the assigned dashboard for '+role,()=>{
    const html=renderToStaticMarkup(<DashboardLinks role={role}/>);
    const href=role==='tourist'?'/tourist#conditions':role==='authority'?'/dashboard':'/'+role;
    expect(html.match(/data-assigned="true"/g)).toHaveLength(1);
    expect(html).toContain('href="'+href+'" data-assigned="true"');
    expect(html.match(/<a /g)).toHaveLength(4);
    expect(html.match(/Assigned role required/g)).toHaveLength(role==='tourist'?3:2);
  });
}
