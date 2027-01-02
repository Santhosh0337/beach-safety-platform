import {Suspense,useState,type ReactNode} from 'react';
import {Skeleton} from '../Skeleton';

// The parent hides inactive sections. Retain drafts until the keyed beach or account changes.
export function OnDemand({active,children}:{active:boolean;children:ReactNode}) {
  const [visited,setVisited]=useState(active);
  if(active && !visited) setVisited(true);
  if(!active && !visited) return null;
  return <Suspense fallback={<Skeleton/>}>{children}</Suspense>;
}
