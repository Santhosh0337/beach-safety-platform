
export type MarineDataSource = 'open-meteo-marine';

export type MarineDataStatus = 'available' | 'stale' | 'unavailable';

export interface MarineConditions {
  beachId: string;
  source: MarineDataSource;
  status: MarineDataStatus;

  coordinates: {
    latitude: number;
    longitude: number;
  };

  observedAt: string;
  fetchedAt: string;

  waveHeightM: number | null;
  wavePeriodSeconds: number | null;
  waveDirectionDegrees: number | null;

  windWaveHeightM: number | null;
  swellWaveHeightM: number | null;
  swellWavePeriodSeconds: number | null;
  swellWaveDirectionDegrees: number | null;

  seaSurfaceTemperatureC: number | null;

  provenance: 'modelled-forecast';
  attribution: string;

  /**
   * Grid-selection metadata. Optional because records stored before coordinate-driven selection
   * do not have it; such records are still validated against the beach before they are served.
   */
  /** The point sent to the provider. It can differ from the beach point (offshore probe). */
  requestPoint?: { latitude: number; longitude: number };
  gridSelection?: 'nearest-sea-cell' | 'offshore-probe';
  /** Distance from the beach reference point to the model grid point, in km. */
  gridDistanceKm?: number;
  /** Fields the provider returned that failed validation and were dropped (never invented). */
  qualityNotes?: string[];
}

export interface MarineProviderError {
  source: MarineDataSource;
  message: string;
  occurredAt: string;
}

export interface BeachCoordinates {
  beachId: string;
  latitude: number;
  longitude: number;
}
