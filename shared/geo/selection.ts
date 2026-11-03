import {
  DEFAULT_BEACH_ID,
  DEFAULT_STATE_CODE,
  getBeach,
  getBeachesForState,
  type BeachId,
} from './beaches.js';
import { getRegion } from './states.js';

/**
 * The user's current region and beach. Pure functions only, so the rules that stop one beach's data
 * leaking into another's view can be tested without a browser.
 *
 * `beachId` is null when the selected state has no registered beach (for example an inland state).
 * Callers must then render an empty state and request no beach data.
 */
export interface Selection {
  stateCode: string;
  beachId: BeachId | null;
}

export const DEFAULT_SELECTION: Selection = { stateCode: DEFAULT_STATE_CODE, beachId: DEFAULT_BEACH_ID };

/** Changing state selects that state's first beach (alphabetical), or none if it has no beach. */
export function selectState(stateCode: string): Selection {
  if (!getRegion(stateCode)) return DEFAULT_SELECTION;
  const first = getBeachesForState(stateCode)[0];
  return { stateCode, beachId: first ? first.id : null };
}

/** Selecting a beach also moves the state to that beach's state, so the two can never disagree. */
export function selectBeach(beachId: string): Selection {
  const beach = getBeach(beachId);
  return beach ? { stateCode: beach.stateCode, beachId: beach.id } : DEFAULT_SELECTION;
}

/** Validates a possibly stale or tampered stored value and returns a consistent selection. */
export function normalizeSelection(value: unknown): Selection {
  if (typeof value !== 'object' || value === null) return DEFAULT_SELECTION;
  const { stateCode, beachId } = value as { stateCode?: unknown; beachId?: unknown };

  if (typeof beachId === 'string' && getBeach(beachId)) return selectBeach(beachId);
  if (typeof stateCode === 'string' && getRegion(stateCode)) return selectState(stateCode);
  return DEFAULT_SELECTION;
}
