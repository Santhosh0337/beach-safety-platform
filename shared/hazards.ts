import { isRegisteredBeachId } from './geo/beaches.js';

export const HAZARD_CATEGORIES = {
  'rip-current': 'Rip current', 'rough-surf': 'Rough surf', 'submerged-obstacle': 'Submerged obstacle',
  'pollution': 'Pollution', 'erosion': 'Erosion / unstable shore', 'marine-life': 'Marine life',
  'infrastructure': 'Infrastructure hazard', 'other': 'Other',
} as const;
export const HAZARD_SEVERITIES = ['moderate', 'high', 'critical'] as const;
export type HazardCategory = keyof typeof HAZARD_CATEGORIES;
export type HazardSeverity = typeof HAZARD_SEVERITIES[number];
export type HazardStatus = 'draft' | 'verified' | 'resolved';
export type HazardAction = 'verify' | 'resolve';

export type HazardInput = {
  beachId: string; title: string; category: HazardCategory; severity: HazardSeverity;
  description: string; evidenceSource: string; evidenceReference: string;
  observedAt: string; expiresAt: string;
};
export type HazardRecord = HazardInput & {
  id: string; status: HazardStatus; version: number;
  createdAt: string; updatedAt: string; verifiedAt: string | null; resolvedAt: string | null;
  history: { action: 'create' | HazardAction; at: string; reason: string }[];
};
export type HazardList = { hazards: HazardRecord[]; truncated: boolean; asOf: string };

// An application review window, not a scientific safety threshold.
export const MAX_REVIEW_DAYS = 30;
const DAY = 86_400_000;
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function iso(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}
function bounded(value: unknown, min: number, max: number): value is string {
  return typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
}

type Validation<T> = { ok: true; value: T } | { ok: false; message: string };
export function validateHazardInput(body: unknown, now: number): Validation<HazardInput> {
  if (!record(body)) return { ok: false, message: 'Invalid hazard data.' };
  const { beachId, title, category, severity, description, evidenceSource, evidenceReference, observedAt, expiresAt } = body;
  if (typeof beachId !== 'string' || !isRegisteredBeachId(beachId)) return { ok: false, message: 'Choose a registered beach.' };
  if (!bounded(title, 5, 100)) return { ok: false, message: 'Title must contain 5–100 characters.' };
  if (typeof category !== 'string' || !Object.hasOwn(HAZARD_CATEGORIES, category)) return { ok: false, message: 'Choose a hazard category.' };
  if (!HAZARD_SEVERITIES.some(s => s === severity)) return { ok: false, message: 'Choose a severity.' };
  if (!bounded(description, 15, 1000)) return { ok: false, message: 'Description must contain 15–1000 characters.' };
  if (!bounded(evidenceSource, 3, 120) || !bounded(evidenceReference, 5, 500)) return { ok: false, message: 'Name the evidence source and provide a traceable reference.' };
  if (!iso(observedAt) || Date.parse(observedAt) > now) return { ok: false, message: 'Observation time must be valid and not in the future.' };
  if (!iso(expiresAt) || Date.parse(expiresAt) <= now || Date.parse(expiresAt) <= Date.parse(observedAt) ||
      Date.parse(expiresAt) - Date.parse(observedAt) > MAX_REVIEW_DAYS * DAY) return { ok: false, message: 'Review expiry must be in the future and within 30 days of observation.' };
  return { ok: true, value: { beachId, title: title.trim(), category: category as HazardCategory,
    severity: severity as HazardSeverity, description: description.trim(), evidenceSource: evidenceSource.trim(),
    evidenceReference: evidenceReference.trim(), observedAt, expiresAt } };
}
export type HazardTransition = { id: string; version: number; action: HazardAction; reason: string };
export function validateHazardTransition(body: unknown): Validation<HazardTransition> {
  if (!record(body) || typeof body.id !== 'string' || !/^[a-f\d]{24}$/i.test(body.id) ||
      typeof body.version !== 'number' || !Number.isSafeInteger(body.version) || body.version < 1 ||
      (body.action !== 'verify' && body.action !== 'resolve') || !bounded(body.reason, 10, 500)) {
    return { ok: false, message: 'A valid record, revision, action and 10–500 character reason are required.' };
  }
  return { ok: true, value: { id: body.id, version: body.version, action: body.action, reason: body.reason.trim() } };
}

export function hazardDisplayStatus(record: Pick<HazardRecord, 'status' | 'expiresAt'>, now: number): HazardStatus | 'expired' {
  if (record.status !== 'resolved' && (!Number.isFinite(Date.parse(record.expiresAt)) || Date.parse(record.expiresAt) <= now)) return 'expired';
  return record.status;
}
