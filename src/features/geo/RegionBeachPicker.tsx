import { useId, useMemo, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { countBeachesByState, getBeachesForState, type Beach } from '../../../shared/geo/beaches';
import { getRegion, searchRegions } from '../../../shared/geo/states';
import { getZonesForBeach } from '../../../shared/geo/zones';

const COUNTS = countBeachesByState();

function countLabel(code: string, coastline: boolean): string {
  const count = COUNTS[code] ?? 0;
  if (count > 0) return `${count} beach${count === 1 ? '' : 'es'}`;
  return coastline ? 'None registered yet' : 'No sea coast';
}

function BeachButton({ beach, active, onSelect }: { beach: Beach; active: boolean; onSelect: (id: string) => void }) {
  const hasZones = getZonesForBeach(beach.id, { includeSimulated: false }).length > 0;
  return (
    <button
      type="button"
      className={active ? 'ds-beach is-active' : 'ds-beach'}
      aria-pressed={active}
      onClick={() => onSelect(beach.id)}
    >
      <span className="ds-beach__name">{beach.name}</span>
      <span className="ds-beach__place">
        {beach.city && beach.city !== beach.district ? `${beach.city}, ` : ''}
        {beach.district}
      </span>
      <span className="ds-beach__coords">
        {beach.lat.toFixed(4)}° N · {beach.lng.toFixed(4)}° E
      </span>
      <span className="ds-beach__tags">
        <span className="ds-tag ds-tag--plain">
          {beach.locationAccuracy === 'verified' ? 'Location verified' : 'Approximate location'}
        </span>
        <span className="ds-tag ds-tag--plain">
          {beach.marineDataSupported ? 'Marine forecast configured' : 'Marine forecast unavailable'}
        </span>
        <span className="ds-tag ds-tag--plain">{hasZones ? 'Zone data available' : 'No verified zone data'}</span>
      </span>
    </button>
  );
}

/**
 * State/UT combobox plus the beaches registered for the chosen region. Used by both the visitor page
 * and the authority dashboard. Choosing a region shows only that region's beaches; regions with none
 * get an honest empty state. A beach in the list is a directory entry, not a claim of safety data.
 */
export function RegionBeachPicker({
  stateCode,
  beachId,
  onStateChange,
  onBeachChange,
  variant = 'visitor',
}: {
  stateCode: string;
  beachId: string | null;
  onStateChange: (code: string) => void;
  onBeachChange: (id: string) => void;
  variant?: 'visitor' | 'authority';
}) {
  const region = getRegion(stateCode);
  const inputId = useId();
  const listId = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [beachQuery, setBeachQuery] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const results = useMemo(() => searchRegions(query ?? ''), [query]);
  const stateBeaches = getBeachesForState(stateCode);
  const needle = beachQuery.trim().toLowerCase();
  const shown = stateBeaches.filter((beach) => {
    if (verifiedOnly && beach.locationAccuracy !== 'verified') return false;
    if (needle === '') return true;
    return [beach.name, beach.district, beach.city ?? ''].some((text) => text.toLowerCase().includes(needle));
  });

  const choose = (code: string) => {
    onStateChange(code);
    setQuery(null);
    setOpen(false);
    setBeachQuery('');
    setVerifiedOnly(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (results.length === 0 ? 0 : (index + 1) % results.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (results.length === 0 ? 0 : (index - 1 + results.length) % results.length));
    } else if (event.key === 'Enter' && open && results[active]) {
      event.preventDefault();
      choose(results[active].code);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setQuery(null);
    }
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setOpen(false);
      setQuery(null);
    }
  };

  return (
    <div className={`ds-picker ds-picker--${variant}`}>
      <div>
        <label className="ds-picker__label" htmlFor={inputId}>
          State or Union Territory
        </label>
        <div className="ds-combo" onBlur={onBlur}>
          <input
            id={inputId}
            className="ds-input"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && results[active] ? `${listId}-${results[active].code}` : undefined}
            autoComplete="off"
            placeholder="Search all states and Union Territories"
            value={query ?? region?.name ?? ''}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
              setActive(0);
            }}
            onFocus={(event) => {
              event.currentTarget.select();
              setOpen(true);
            }}
            onClick={() => setOpen(true)}
            onKeyDown={onKeyDown}
          />
          {open && (
            <ul id={listId} className="ds-combo__list" role="listbox" aria-label="States and Union Territories">
              {results.length === 0 && <li className="ds-combo__empty">No state or Union Territory matches.</li>}
              {results.map((item, index) => (
                <li
                  key={item.code}
                  id={`${listId}-${item.code}`}
                  role="option"
                  aria-selected={item.code === stateCode}
                  className={index === active ? 'ds-combo__option is-active' : 'ds-combo__option'}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(item.code)}
                >
                  <span>
                    {item.name}
                    {item.unionTerritory ? ' (UT)' : ''}
                  </span>
                  <span className="ds-combo__count">{countLabel(item.code, item.coastline)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {region && stateBeaches.length === 0 && (
        <div className="ds-empty" role="status">
          <p className="ds-empty__title">
            {region.coastline ? `No beaches registered for ${region.name} yet` : `${region.name} has no sea coast`}
          </p>
          <p className="ds-empty__text">
            {region.coastline
              ? 'The beach directory is an initial list and does not cover every beach. This does not mean there are no beaches, or that none have hazards. Follow posted signs and local guidance.'
              : 'There are no beaches to list here. Choose a coastal state or Union Territory to see its beaches.'}
          </p>
        </div>
      )}

      {stateBeaches.length > 0 && (
        <div>
          <div className="ds-picker__tools">
            <div className="ds-picker__search">
              <label className="ds-picker__label" htmlFor={`${inputId}-beach`}>
                Beaches in {region?.name} <span aria-live="polite">({verifiedOnly || needle ? `Showing ${shown.length} of ${stateBeaches.length}` : stateBeaches.length})</span>
              </label>
              <input
                id={`${inputId}-beach`}
                className="ds-input"
                type="search"
                placeholder="Search by beach, district or city"
                value={beachQuery}
                onChange={(event) => setBeachQuery(event.target.value)}
              />
            </div>
            <label className="ds-check">
              <input type="checkbox" checked={verifiedOnly} onChange={(event) => setVerifiedOnly(event.target.checked)} />
              Verified location only
            </label>
          </div>

          {shown.length === 0 ? (
            <p className="ds-hint" role="status">
              No beaches match your search.
            </p>
          ) : (
            <div className="ds-beaches" role="group" aria-label={`Beaches in ${region?.name}`}>
              {shown.map((beach) => (
                <BeachButton key={beach.id} beach={beach} active={beach.id === beachId} onSelect={onBeachChange} />
              ))}
            </div>
          )}
          <p className="ds-hint">
            Listing a beach means only that its name and location are known. It does not mean the beach has verified
            hazards, advisories, facilities or safety zones.
          </p>
        </div>
      )}
    </div>
  );
}
