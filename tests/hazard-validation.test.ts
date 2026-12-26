import { describe, it, expect } from 'vitest';
import { validateHazardInput, validateHazardTransition, hazardDisplayStatus } from '../shared/hazards';
const now = Date.parse('2026-12-20T12:00:00.000Z');
const good = { beachId: 'marina-chennai', title: 'Inspection record', category: 'other', severity: 'moderate',
  description: 'Test inspection documentation only.', evidenceSource: 'Test inspection team', evidenceReference: 'Test log 01',
  observedAt: '2026-12-20T10:00:00.000Z', expiresAt: '2026-12-21T12:00:00.000Z' };
describe('hazard input', () => {
  it('accepts evidence and strips spoofed lifecycle or actor fields', () => {
    expect(validateHazardInput({ ...good, status: 'verified', verifiedAt: good.observedAt, actor: 'spoof' }, now)).toEqual({ ok: true, value: good });
  });
  it.each([
    { beachId: 'invalid' }, { category: 'constructor' }, { severity: 'safe' },
    { title: ' ' }, { description: 'short' }, { evidenceSource: '' }, { evidenceReference: ' ' },
    { observedAt: '2026-12-21T01:00:00.000Z' }, { observedAt: '2026-02-30T10:00:00.000Z' },
    { expiresAt: '2026-12-20T12:00:00.000Z' }, { expiresAt: '2027-02-21T12:00:00.000Z' },
    { expiresAt: 'tomorrow' },
  ])('rejects invalid input %j', invalid => {
    expect(validateHazardInput({ ...good, ...invalid }, now).ok).toBe(false);
  });
  it('requires a revision and reason for lifecycle changes', () => {
    const input = { id: '507f1f77bcf86cd799439011', action: 'verify', version: 1, reason: 'Reviewed test evidence' };
    expect(validateHazardTransition(input).ok).toBe(true);
    for (const invalid of [{ version: 0 }, { version: 1.1 }, { action: 'publish' }, { reason: 'no' }, { id: 'x' }])
      expect(validateHazardTransition({ ...input, ...invalid }).ok).toBe(false);
  });
  it('distinguishes expiry from resolution and never treats expiry as safety', () => {
    expect(hazardDisplayStatus({ status: 'verified', expiresAt: new Date(now).toISOString() }, now)).toBe('expired');
    expect(hazardDisplayStatus({ status: 'draft', expiresAt: 'invalid' }, now)).toBe('expired');
    expect(hazardDisplayStatus({ status: 'resolved', expiresAt: new Date(now).toISOString() }, now)).toBe('resolved');
  });
});
