import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,vi} from 'vitest';
import {FieldDesk} from './FieldDesk';

const read=vi.hoisted(()=>vi.fn());
vi.mock('@clerk/react',()=>({useAuth:()=>({isSignedIn:true,isLoaded:true,sessionId:'fixture'})}));
vi.mock('./tourist/useResource',()=>({useResource:read}));
vi.mock('./useWrite',()=>({useWrite:()=>({})}));

function render(role:string,mode:'active'|'history'|'create'|'all') {
  const row={type:role==='fisherman'?'trip':'sos',id:'a',stage:'active',actions:['return'],history:[]};
  const rows=role==='fisherman'?[row,{...row,id:'b',stage:'returned',actions:[]}]:
    role==='lifeguard'?[{...row,stage:'on-scene',actions:['observe']}]:[];
  read.mockReturnValue({state:{kind:'ok',data:{role,rows,reports:[]}}});
  return renderToStaticMarkup(<FieldDesk mode={mode} beachId="marina-chennai" onCreated={()=>{}}/>);
}
it('keeps safe return in active trips and includes returned trips in history',()=>{
  expect(render('fisherman','active')).toContain('Confirm safe return');
  expect(render('fisherman','active')).not.toContain('exercise-b');
  expect(render('fisherman','history')).toContain('exercise-b');
  expect(render('fisherman','create')).toContain('Register simulated trip');
});
it('shows simulation copy and response controls for their respective roles',()=>{
  expect(render('tourist','create')).toContain('SOS exercise');
  expect(render('tourist','create')).toContain('No dispatch');
  expect(render('lifeguard','active')).toContain('Choose observation');
  expect(render('lifeguard','active')).toContain('On scene');
  expect(render('authority','all')).not.toContain('Start simulation');
});
