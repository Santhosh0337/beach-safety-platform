import { useCallback, useState } from 'react';
import {
  DEFAULT_SELECTION,
  normalizeSelection,
  selectBeach,
  selectState,
  type Selection,
} from '../../../shared/geo/selection';

const STORAGE_KEY = 'bs-selection';

function read(): Selection {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return normalizeSelection(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_SELECTION;
  }
}

function write(selection: Selection): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(selection));
  } catch {
    // The choice still applies for this visit if it cannot be saved.
  }
}

/**
 * The selected state/UT and beach, shared by the visitor page and the authority dashboard (kept in
 * localStorage so the choice follows the user between them). Stored values are re-validated against
 * the registry on every load, so a stale or edited value can never select an unknown beach.
 */
export function useBeachSelection() {
  const [selection, setSelection] = useState<Selection>(read);

  const chooseState = useCallback((stateCode: string) => {
    const next = selectState(stateCode);
    write(next);
    setSelection(next);
  }, []);

  const chooseBeach = useCallback((beachId: string) => {
    const next = selectBeach(beachId);
    write(next);
    setSelection(next);
  }, []);

  return { selection, chooseState, chooseBeach };
}
