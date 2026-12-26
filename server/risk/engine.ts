/**
 * Prototype sea-state indicator. READ BEFORE CHANGING OR RELYING ON IT.
 *
 * WHAT IT IS: a rule-based summary of ONE modelled marine forecast for the sea area near a beach.
 * It combines wave height, wave period, wave direction, swell and wind-wave information, and
 * checks data freshness and completeness.
 *
 * WHAT IT IS NOT: a drowning-risk prediction, an official assessment, or a statement that a beach
 * is safe. The thresholds below are ILLUSTRATIVE prototype settings. They have not been validated
 * against incident data for any beach, and the same numbers are applied to every coast. The model
 * cannot see rip currents, shorelines, tides at the beach, crowding, or local hazards.
 *
 * RULES (in order):
 *  1. Confirmed official closure or critical hazard: RED, regardless of any forecast value.
 *  2. Evidence not available, stale, too old or without a valid wave height: GRAY.
 *  3. Base band from significant wave height: >= 2.5 m red, >= 1.2 m orange, otherwise "low".
 *  4. Modifiers can only RAISE the band one step (never lower it): energetic long-period swell
 *     (swell height >= 1.0 m and swell period >= 10 s) and wind-wave chop (wind-wave >= 1.2 m).
 *  5. Complete low band is yellow from 1.0 m and green below that. Required fields: valid wave height, wave period, wave
 *     direction and at least one of swell or wind-wave height, all fresh, with no modifier fired.
 *     A low wave height with missing fields is GRAY, never green.
 *  6. Sea surface temperature and wave direction are reported as context only. They do not change
 *     the level.
 * GREEN therefore means "lower assessed sea-state risk in the model", not "safe".
 */

export type PrototypeRiskLevel = 'red' | 'orange' | 'yellow' | 'green' | 'gray';

export type EvidenceStatus = 'available' | 'stale' | 'unavailable';

export const METHODOLOGY_VERSION = 'sea-state-indicator-v3';

export interface RiskInput {
  beachId: string;
  evidenceStatus: EvidenceStatus;
  waveHeightM: number | null;
  modelAgeSeconds: number | null;
  wavePeriodSeconds?: number | null;
  waveDirectionDegrees?: number | null;
  windWaveHeightM?: number | null;
  swellWaveHeightM?: number | null;
  swellWavePeriodSeconds?: number | null;
  seaSurfaceTemperatureC?: number | null;
  criticalHazardConfirmed?: boolean;
  officialClosureConfirmed?: boolean;
}

export interface RiskAssessment {
  beachId: string;
  level: PrototypeRiskLevel;
  score: number | null;
  assessmentStatus: 'provisional' | 'insufficient-evidence' | 'override';
  reasons: string[];
  provenance: 'live-model' | 'unavailable' | 'authority-entered';
  methodology: string;
  disclaimer: string;
}

const DISCLAIMER =
  'Prototype only. Not an official beach-safety assessment. ' +
  'Modelled wave forecasts cannot detect rip currents or establish that a beach is safe.';

export const MODEL_BANDS = { caution: 1, elevated: 1.2, severe: 2.5 } as const;
const MAX_MODEL_AGE_SECONDS = 3 * 60 * 60;

function isValidNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function insufficient(beachId: string, reasons: string[]): RiskAssessment {
  return {
    beachId,
    level: 'gray',
    score: null,
    assessmentStatus: 'insufficient-evidence',
    reasons,
    provenance: 'unavailable',
    methodology: METHODOLOGY_VERSION,
    disclaimer: DISCLAIMER,
  };
}

function override(beachId: string, reason: string): RiskAssessment {
  return {
    beachId,
    level: 'red',
    score: null,
    assessmentStatus: 'override',
    reasons: [reason],
    provenance: 'authority-entered',
    methodology: METHODOLOGY_VERSION,
    disclaimer: DISCLAIMER,
  };
}

type Band = 0 | 1 | 2; // low, orange, red

export function assessBeachRisk(input: RiskInput): RiskAssessment {
  // 1. Confirmed critical conditions take precedence over any forecast.
  if (input.officialClosureConfirmed) return override(input.beachId, 'An official beach closure has been confirmed.');
  if (input.criticalHazardConfirmed) {
    return override(input.beachId, 'An authority-entered closure or critical hazard applies. Check current local notices.');
  }

  // 2. Never convert missing, stale or invalid evidence into a green status.
  if (input.evidenceStatus !== 'available') {
    return insufficient(input.beachId, [
      input.evidenceStatus === 'stale' ? 'Marine forecast evidence is stale.' : 'Marine forecast evidence is unavailable.',
    ]);
  }
  if (!isValidNumber(input.modelAgeSeconds) || input.modelAgeSeconds < 0 || input.modelAgeSeconds > MAX_MODEL_AGE_SECONDS) {
    return insufficient(input.beachId, ['Forecast age is missing, invalid or outside the freshness limit.']);
  }
  if (!isValidNumber(input.waveHeightM) || input.waveHeightM < 0) {
    return insufficient(input.beachId, ['A valid wave-height value is unavailable.']);
  }

  const reasons: string[] = [];
  const height = input.waveHeightM;

  // 3. Base band. Illustrative thresholds, not validated safety standards.
  let band: Band = 0;
  if (height >= MODEL_BANDS.severe) {
    band = 2;
    reasons.push('Illustrative rule: significant wave height is at least 2.5 m.');
  } else if (height >= MODEL_BANDS.elevated) {
    band = 1;
    reasons.push('Illustrative rule: significant wave height is at least 1.2 m.');
  } else {
    reasons.push(`Significant wave height is ${height.toFixed(1)} m, below the illustrative 1.2 m threshold.`);
  }

  // 4. Modifiers raise, never lower.
  let raised = false;
  if (
    isValidNumber(input.swellWaveHeightM) &&
    isValidNumber(input.swellWavePeriodSeconds) &&
    input.swellWaveHeightM >= 1.0 &&
    input.swellWavePeriodSeconds >= 10
  ) {
    raised = true;
    reasons.push(
      `Energetic long-period swell is forecast (${input.swellWaveHeightM.toFixed(1)} m at ${input.swellWavePeriodSeconds.toFixed(0)} s), which raises the level one step.`,
    );
  }
  if (isValidNumber(input.windWaveHeightM) && input.windWaveHeightM >= 1.2) {
    raised = true;
    reasons.push(`Wind-wave chop of ${input.windWaveHeightM.toFixed(1)} m is forecast, which raises the level one step.`);
  }
  if (raised && band < 2) band = (band + 1) as Band;

  // 6. Context only.
  if (isValidNumber(input.wavePeriodSeconds)) reasons.push(`Wave period ${input.wavePeriodSeconds.toFixed(1)} s (context).`);
  if (isValidNumber(input.seaSurfaceTemperatureC)) {
    reasons.push(`Sea surface temperature ${input.seaSurfaceTemperatureC.toFixed(1)} °C (context, does not change the level).`);
  }

  if (band === 2) return provisional(input.beachId, 'red', null, reasons);
  if (band === 1) return provisional(input.beachId, 'orange', 75, reasons);

  // 5. Low becomes green only when the forecast is complete.
  const missing: string[] = [];
  if ((isValidNumber(input.wavePeriodSeconds) && input.wavePeriodSeconds<=0) ||
    (isValidNumber(input.waveDirectionDegrees) && (input.waveDirectionDegrees<0 || input.waveDirectionDegrees>360)) ||
    [input.windWaveHeightM,input.swellWaveHeightM].some(x=>isValidNumber(x)&&x<0)) {
    return insufficient(input.beachId,['Inconsistent model measurements.']);
  }
  if (!isValidNumber(input.wavePeriodSeconds)) missing.push('wave period');
  if (!isValidNumber(input.waveDirectionDegrees)) missing.push('wave direction');
  if (!isValidNumber(input.swellWaveHeightM) && !isValidNumber(input.windWaveHeightM)) {
    missing.push('swell or wind-wave height');
  }
  if (missing.length > 0) {
    return insufficient(input.beachId, [
      ...reasons,
      `The forecast is incomplete (missing ${missing.join(', ')}), so a lower-risk classification is not made. This is not an indication of safety.`,
    ]);
  }

  if (height >= MODEL_BANDS.caution) {
    reasons.push('Provisional caution band from 1.0 m to below 1.2 m.');
    return provisional(input.beachId,'yellow',45,reasons);
  }
  reasons.push('Lower assessed sea-state risk in the model. This is not a statement that the beach is safe.');
  return provisional(input.beachId, 'green', 20, reasons);
}

function provisional(beachId: string, level: PrototypeRiskLevel, score: number | null, reasons: string[]): RiskAssessment {
  return {
    beachId,
    level,
    score,
    assessmentStatus: 'provisional',
    reasons: [...reasons, 'This result uses modelled sea state only; other hazards may be present.'],
    provenance: 'live-model',
    methodology: METHODOLOGY_VERSION,
    disclaimer: DISCLAIMER,
  };
}
