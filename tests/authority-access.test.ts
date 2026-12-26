import { describe, expect, it } from 'vitest';
import { authorizedBeachIds, parseAuthorityScope, resolveUserAccess } from '../shared/access';

describe('authority assignments', () => {
  it('fails closed for missing or invalid scope', () => {
    for (const value of [null, undefined, [], ['TN', 'fake'], 'TN', true, ['national']]) {
      expect(parseAuthorityScope(value)).toBeNull();
      expect(authorizedBeachIds(resolveUserAccess('authority', value))).toEqual([]);
    }
  });
  it('never grants non-authorities a scope', () => {
    for (const role of ['tourist', 'fisherman', 'lifeguard', 'admin', null]) {
      expect(authorizedBeachIds(resolveUserAccess(role, 'national'))).toEqual([]);
    }
  });
  it('restricts multiple regions to their registered beaches', () => {
    expect(parseAuthorityScope(['TN', 'TN', 'AP'])).toEqual(['TN', 'AP']);
    const ids = authorizedBeachIds(resolveUserAccess('authority', ['TN', 'AP']));
    expect(ids).toContain('rushikonda');
    expect(ids).toContain('marina-chennai');
    expect(ids).not.toContain('baga');
  });
  it('grants nationwide scope only when explicit', () => {
    expect(authorizedBeachIds(resolveUserAccess('authority', 'national'))).toHaveLength(40);
  });
});
