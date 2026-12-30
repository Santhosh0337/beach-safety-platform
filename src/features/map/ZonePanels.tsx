import {Skeleton} from '../../Skeleton';
import type { Beach } from '../../../shared/geo/beaches';
import {
  NO_ZONE_DATA_MESSAGE,
  SOURCE_LABEL,
  ZONE_LEVEL_COLOR,
  ZONE_LEVEL_LABEL,
  ZONE_LEVEL_MEANING,
  displayLevel,
  type BeachZone,
  type ZoneLevel,
} from '../../../shared/geo/zones';
import type { MarineResponse } from '../../tourist/types';
import { useResource } from '../../tourist/useResource';

const LEVELS: readonly ZoneLevel[] = ['green', 'yellow', 'orange', 'red', 'gray'];

const CLASSIFICATION_LABEL: Record<BeachZone['classification'], string> = {
  low: 'Lower risk',
  moderate: 'Moderate',
  high: 'High',
  unknown: 'Unknown',
};

function formatWhen(iso: string | undefined): string {
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) return 'No update time recorded';
  return `${new Date(ms).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })} IST`;
}

function Swatch({ level, simulated }: { level: ZoneLevel; simulated?: boolean }) {
  return (
    <span
      className={simulated ? 'ds-swatch ds-swatch--sim' : 'ds-swatch'}
      style={{ backgroundColor: ZONE_LEVEL_COLOR[level] }}
      aria-hidden="true"
    />
  );
}

/** What each map colour means. Shown next to every beach map, in both dashboards. */
export function ZoneLegend({ showSimulatedKey, geometryNote }: { showSimulatedKey: boolean; geometryNote?: string }) {
  return (
    <section className="ds-card" aria-labelledby="ds-legend-title">
      <header className="ds-card__head">
        <h3 id="ds-legend-title" className="ds-card__title">
          Map legend
        </h3>
      </header>
      <div className="ds-legend">
        {LEVELS.map((level) => (
          <div key={level} className="ds-legend__item">
            <Swatch level={level} />
            <span>
              <span className="ds-legend__name">{ZONE_LEVEL_LABEL[level]}</span>
              <span className="ds-legend__meaning">{ZONE_LEVEL_MEANING[level]}</span>
            </span>
          </div>
        ))}
        {showSimulatedKey && (
          <div className="ds-legend__item">
            <Swatch level="gray" simulated />
            <span>
              <span className="ds-legend__name">Dashed outline · SIM</span>
              <span className="ds-legend__meaning">
                Simulated demonstration zone. It is not live information, not a surveyed boundary and not a real hazard.
              </span>
            </span>
          </div>
        )}
        {geometryNote && <p className="ds-hint ds-legend__note">{geometryNote}</p>}
      </div>
    </section>
  );
}

const fmtNumber = (value: number | null | undefined, unit: string, digits = 1) =>
  typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(digits)} ${unit}` : null;
const fmtDegrees = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value)}°` : null;

/**
 * Modelled marine readings for a live zone. Fetched only when such a zone is selected, so the map does
 * not make an extra request for readings nobody looked at. Missing fields are omitted, never shown as zero.
 */
function LiveReadings({ beachId }: { beachId: string }) {
  const { state } = useResource<MarineResponse>(`/api/marine?beachId=${encodeURIComponent(beachId)}`, false);
  if (state.kind === 'loading') return <Skeleton label="Loading forecast readings"/>;
  if (state.kind === 'error') return <span>Forecast readings could not be loaded: {state.message}</span>;
  if (state.kind !== 'ok') return null;
  const d = state.data.data;
  const rows: [string, string | null][] = [
    ['Wave height', fmtNumber(d.waveHeightM, 'm')],
    ['Wave period', fmtNumber(d.wavePeriodSeconds, 's')],
    ['Wave direction', fmtDegrees(d.waveDirectionDegrees)],
    ['Swell height', fmtNumber(d.swellWaveHeightM, 'm')],
    ['Swell period', fmtNumber(d.swellWavePeriodSeconds, 's')],
    ['Swell direction', fmtDegrees(d.swellWaveDirectionDegrees)],
    ['Wind-wave height', fmtNumber(d.windWaveHeightM, 'm')],
    ['Sea-surface temperature', fmtNumber(d.seaSurfaceTemperatureC, '°C')],
  ];
  const shown = rows.filter((row): row is [string, string] => row[1] !== null);
  return (
    <span>
      {shown.length === 0 ? (
        'The forecast reported no readings.'
      ) : (
        <span className="ds-readings">
          {shown.map(([name, value]) => (
            <span key={name} className="ds-readings__row">
              <span className="ds-readings__k">{name}</span>
              <span>{value}</span>
            </span>
          ))}
        </span>
      )}
      <span className="ds-readings__note">
        Modelled forecast for the whole beach area (nearest sea grid point
        {typeof d.gridDistanceKm === 'number' ? `, about ${d.gridDistanceKm.toFixed(1)} km away` : ''}), not a measurement at this spot.
        {state.data.status === 'stale' ? ' These values are stale (older than the freshness limit).' : ''}
      </span>
    </span>
  );
}

/** Keyboard- and screen-reader-friendly alternative to clicking zones on the map. */
export function ZoneList({
  zones,
  selectedId,
  onSelect,
}: {
  zones: readonly BeachZone[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (zones.length === 0) return null;
  return (
    <div className="ds-zonelist" role="group" aria-label="Zones on this map">
      {zones.map((zone) => {
        const { level } = displayLevel(zone);
        return (
          <button
            key={zone.id}
            type="button"
            className={zone.id === selectedId ? 'ds-zonebtn is-active' : 'ds-zonebtn'}
            aria-pressed={zone.id === selectedId}
            onClick={() => onSelect(zone.id)}
          >
            <Swatch level={level} simulated={zone.source === 'simulated'} />
            <span className="ds-zonebtn__name">{zone.name}</span>
            {zone.source === 'simulated' && <span className="ds-badge ds-badge--sim">SIM</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Details of the selected zone: classification, reason, advisory, source, time and provenance. */
export function ZoneDetail({
  beach,
  zones,
  zone,
  includeSimulated,
  variant,
  emptyMessage,
}: {
  beach: Beach;
  zones: readonly BeachZone[];
  zone: BeachZone | null;
  includeSimulated: boolean;
  variant: 'visitor' | 'authority';
  emptyMessage?: string | null;
}) {
  if (zones.length === 0) {
    return (
      <div className="ds-detail" role="status">
        <p className="ds-detail__title">{emptyMessage ?? NO_ZONE_DATA_MESSAGE}</p>
        <p className="ds-hint">
          {includeSimulated
            ? `No demonstration overlay is available for ${beach.name}. This does not describe real conditions.`
            : 'Without verified zones, no part of this beach is marked lower risk. Missing data is never treated as safe.'}
        </p>
      </div>
    );
  }

  if (!zone) {
    return (
      <p className="ds-hint ds-detail" role="status">
        Select a zone on the map or in the list to see why it is classified that way.
      </p>
    );
  }

  const display = displayLevel(zone);
  const provenance =
    zone.source === 'simulated'
      ? 'SIMULATED demonstration data. Not live and not real.'
      : zone.source === 'live-model'
        ? 'Computed from a modelled marine forecast. Not a surveyed zone and not a safety assessment.'
        : zone.source === 'authority'
          ? 'Manually provided by an authority.'
          : 'Verified record.';

  return (
    <div className="ds-detail" aria-live="polite">
      <p className="ds-detail__title">{zone.name}</p>
      {zone.source === 'simulated' && (
        <p className="ds-detail__sim">
          <strong>SIMULATED.</strong> This is a demonstration overlay, not an assessment of this beach.
        </p>
      )}
      <dl>
        <dt>Risk status</dt>
        <dd>
          <strong>{ZONE_LEVEL_LABEL[display.level]}</strong>
        </dd>
        <dt>Classification</dt>
        <dd>{CLASSIFICATION_LABEL[zone.classification]}</dd>
        <dt>Reason</dt>
        <dd>{zone.reason ?? 'No reason recorded.'}</dd>
        <dt>Advisory</dt>
        <dd>{zone.advisory ?? 'No advisory available.'}</dd>
        <dt>Data source</dt>
        <dd>
          {SOURCE_LABEL[zone.source]}
          {zone.sourceName ? ` · ${zone.sourceName}` : ''}
        </dd>
        {zone.section && (
          <>
            <dt>Section</dt>
            <dd>Zone {zone.section} along the shore</dd>
          </>
        )}
        <dt>Marine readings</dt>
        <dd>
          {zone.source === 'simulated' ? (
            zone.sampleReadings ? (
              <span>
                <span className="ds-readings">
                  <span className="ds-readings__row">
                    <span className="ds-readings__k">Wave height</span>
                    <span>{zone.sampleReadings.waveHeightM.toFixed(1)} m</span>
                  </span>
                  <span className="ds-readings__row">
                    <span className="ds-readings__k">Wave period</span>
                    <span>{zone.sampleReadings.wavePeriodSeconds.toFixed(0)} s</span>
                  </span>
                  <span className="ds-readings__row">
                    <span className="ds-readings__k">Wave direction</span>
                    <span>{zone.sampleReadings.waveDirectionDegrees}°</span>
                  </span>
                </span>
                <span className="ds-readings__note">SIMULATED sample values for display only. The demonstration colours are not calculated from them.</span>
              </span>
            ) : (
              'No readings. Evidence for this sample zone is unknown.'
            )
          ) : zone.source === 'live-model' || zone.source === 'authority' ? (
            <LiveReadings beachId={zone.beachId} />
          ) : (
            'No marine readings are attached to this record.'
          )}
        </dd>
        <dt>Last updated</dt>
        <dd>{zone.source === 'simulated' ? 'Not applicable: simulated sample, no real update time.' : formatWhen(zone.updatedAt)}</dd>
        <dt>Information type</dt>
        <dd>{provenance}</dd>
        {zone.geometryBasis && (
          <>
            <dt>Outline basis</dt>
            <dd>
              {zone.geometryBasis.summary}
              {zone.geometryBasis.attribution ? ` ${zone.geometryBasis.attribution}` : ''}
            </dd>
          </>
        )}
        {variant === 'authority' && (
          <>
            <dt>Zone ID</dt>
            <dd className="cc-mono">{zone.id}</dd>
            <dt>Source key</dt>
            <dd className="cc-mono">{zone.source}</dd>
          </>
        )}
      </dl>
      {display.note && <p className="ds-detail__note">{display.note}</p>}
    </div>
  );
}
