import {expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {InboxSignIn} from './InboxSignIn';
const auth=vi.hoisted(()=>vi.fn());
vi.mock('@clerk/react',()=>({useAuth:auth,SignInButton:({forceRedirectUrl}:{forceRedirectUrl:string})=><span>{forceRedirectUrl}</span>}));
it('shows a private inbox prompt with a fixed return path only for signed-out users',()=>{
  const render=()=>renderToStaticMarkup(<InboxSignIn onDismiss={()=>{}}/>);
  auth.mockReturnValue({isLoaded:false});
  expect(render()).toBe('');
  auth.mockReturnValue({isLoaded:true,isSignedIn:false});
  expect(render()).toContain('/tourist#notifications');
  expect(render()).toContain('Continue browsing');
  auth.mockReturnValue({isLoaded:true,isSignedIn:true});
  expect(render()).toBe('');
});
