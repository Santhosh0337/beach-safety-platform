import {origins} from '../policy.js';

import { createClerkClient } from '@clerk/backend';
import type { VercelRequest } from '@vercel/node';

const secretKey = process.env.CLERK_SECRET_KEY;
const publishableKey = process.env.VITE_CLERK_PUBLISHABLE_KEY;

if (!secretKey) {
  throw new Error('Missing CLERK_SECRET_KEY environment variable');
}

if (!publishableKey) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY environment variable');
}

const clerkClient = createClerkClient({
  secretKey,
  publishableKey,
});

export async function authenticateClerkRequest(req: VercelRequest) {
  const allowed=origins();
  const {origin,authorization}=req.headers;
  // Only forward the bearer token. Never derive the verification URL from proxy headers.
  if ((origin && !allowed.includes(origin)) || typeof authorization!=='string' ||
      !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(authorization) ||
      authorization.length>8192) return {status:'signed-out'} as const;
  const request=new Request('https://alai.invalid/api',{
    method:req.method,headers:{authorization}
  });
  return clerkClient.authenticateRequest(request,{
    acceptsToken:'session_token', authorizedParties:allowed
  });
}
