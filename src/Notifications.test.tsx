import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,vi} from 'vitest';
import {Notifications} from './Notifications';

const read=vi.hoisted(()=>vi.fn());
vi.mock('./tourist/useResource',()=>({useResource:read}));
vi.mock('./useWrite',()=>({useWrite:()=>({})}));
const render=()=>renderToStaticMarkup(<Notifications choose={()=>{}}/>);
it('shows unseen urgency, hides acknowledged entries, and qualifies push acceptance',()=>{
  const item={id:'test',beachId:'marina-chennai',label:'TRIP · overdue',urgent:true,at:new Date().toISOString()};
  read.mockReturnValue({state:{kind:'ok',data:{checked:item.at,
    items:[item,{...item,id:'other',label:'previous case',acknowledged:true}],
    push:{state:'accepted',at:item.at},publicKey:'test'}}});
  const html=render();
  expect(html).toContain('1 urgent');
  expect(html).toContain('1 new');
  expect(html).toContain('TRIP · overdue');
  expect(html).not.toContain('previous case');
  expect(html).toContain('delivery unconfirmed');
  expect(read).toHaveBeenCalledWith('/api/notifications',true);
});
it('offers retry without claiming there are zero updates on errors',()=>{
  read.mockReturnValue({state:{kind:'error',message:'Access unavailable'}});
  const html=render();
  expect(html).toContain('Access unavailable');
  expect(html).toContain('Refresh notifications');
  expect(html).not.toContain('0 new');
});
it('offers tracking only for linked exercises and uses inbox-specific actions',()=>{
  const at=new Date().toISOString();
  const base={beachId:'marina-chennai',urgent:false,at,acknowledged:false};
  read.mockReturnValue({state:{kind:'ok',data:{checked:at,items:[
    {...base,id:'a',label:'SOS',kind:'exercise',exerciseId:'unique'},
    {...base,id:'b',label:'Report',kind:'report'},
    {...base,id:'c',label:'Notice',kind:'notice'}
  ]}}});
  const html=render();
  expect(html.match(/Track request/g)).toHaveLength(1);
  expect(html.match(/>View beach</g)).toHaveLength(3);
  expect(html.match(/>Mark as read</g)).toHaveLength(3);
  expect(html).toContain('Show read notifications');
});
it('distinguishes category, priority and unread counts, and limits bulk reads to the feed',()=>{
  const at=new Date().toISOString();
  const data={checked:at,truncated:false,items:[
    {id:'a',at,kind:'report',label:'Report · under-review',acknowledged:false},
    {id:'b',at,kind:'exercise',label:'SOS · on-scene',urgent:true,acknowledged:false}
  ]};
  read.mockReturnValue({state:{kind:'ok',data}});
  expect(render()).toContain('Mark all as read');
  expect(render()).toContain('data-kind="report"');
  const priority=renderToStaticMarkup(<Notifications priority choose={()=>{}}/>);
  expect(priority.indexOf('SOS · on scene')).toBeLessThan(priority.indexOf('Report · under review'));
  data.truncated=true;
  expect(render()).toContain('Mark latest 50 as read');
  data.items.forEach(item=>item.acknowledged=true);
  expect(render()).not.toContain('Mark latest');
});
