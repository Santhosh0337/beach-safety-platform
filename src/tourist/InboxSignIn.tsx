import {SignInButton,useAuth} from '@clerk/react';
import {VisitorIcon} from './visitorIcons';

export function InboxSignIn({onDismiss}:{onDismiss:()=>void}){
  const {isLoaded,isSignedIn}=useAuth();
  if(!isLoaded || isSignedIn) return null;
  return <section id="notifications" className="vs-card vs-pad-lg" aria-labelledby="private-inbox">
    <h2 className="vs-h2" id="private-inbox"><VisitorIcon name="bell"/> Sign in to view your notifications</h2>
    <p>Use the account that enabled alerts on this browser. Your inbox will open after sign-in.
      This prototype does not dispatch emergency services.</p>
    <div className="alai-heading">
      <SignInButton mode="modal" forceRedirectUrl="/tourist#notifications">
        <button className="vs-btn vs-btn--primary">Sign in to open inbox</button>
      </SignInButton>
      <button className="vs-btn" onClick={onDismiss}>Continue browsing</button>
    </div>
  </section>;
}
