import { BEACHES } from './geo/beaches.js';
import { getRegion } from './geo/states.js';

export const USER_ROLES = ['tourist', 'fisherman', 'lifeguard', 'authority'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export type AuthorityScope = 'national' | string[];
export type UserAccess = { role: UserRole; authorityScope: AuthorityScope | null };
export type UserProfile = UserAccess & { userId: string };

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && USER_ROLES.some((role) => role === value);
}

/** No implicit national access: malformed, empty and missing assignments grant nothing. */
export function parseAuthorityScope(value: unknown): AuthorityScope | null {
  if (value === 'national') return value;
  if (!Array.isArray(value) || !value.length ||
      !value.every((code) => typeof code === 'string' && getRegion(code))) return null;
  return [...new Set(value as string[])];
}

export function resolveUserAccess(role: unknown, scope: unknown): UserAccess {
  const validRole = isUserRole(role) ? role : 'tourist';
  return {
    role: validRole,
    authorityScope: validRole === 'authority' ? parseAuthorityScope(scope) : null,
  };
}

/** Also used in database query filters. Never trust a region or beach supplied by a client. */
export function authorizedBeachIds(access: UserAccess): string[] {
  if (access.role !== 'authority') return [];
  const scope = parseAuthorityScope(access.authorityScope);
  if (!scope) return [];
  return BEACHES.filter((beach) => beach.active &&
    (scope === 'national' || scope.includes(beach.stateCode))).map((beach) => beach.id);
}
