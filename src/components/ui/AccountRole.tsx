import { useAuth } from '@clerk/react';
import { isUserRole, type UserProfile, type UserRole } from '../../../shared/access';
import { useResource } from '../../tourist/useResource';
import './account-role.css';

const labels: Record<UserRole, string> = {
  tourist: 'Tourist',
  fisherman: 'Fisherman',
  lifeguard: 'Lifeguard',
  authority: 'Authority',
};

export function AccountRole() {
  const { isSignedIn, userId, sessionId } = useAuth();
  if (!isSignedIn || !userId) return null;
  return <SessionRole key={sessionId ?? userId} userId={userId} />;
}

function SessionRole({ userId }: { userId: string }) {
  const { state } = useResource<UserProfile>('/api/me', true);
  if (state.kind !== 'ok' || state.data?.userId !== userId || !isUserRole(state.data.role)) {
    return null;
  }
  const label = labels[state.data.role];
  return <span className="alai-account-role" title="Account role">{label}</span>;
}
