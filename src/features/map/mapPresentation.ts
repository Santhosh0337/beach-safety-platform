import type { BeachMapModel, LiveEvidence } from '../../../shared/geo/mapModel';
import { displayLevel } from '../../../shared/geo/zones';
import type { ApiErrorBody, RiskResponse } from '../../tourist/types';

/** Structural resource state, kept independent of the browser/authenticated fetch hook. */
export type MapRiskResource =
  | { kind: 'loading' }
  | { kind: 'ok'; data: RiskResponse }
  | { kind: 'error'; message: string; body?: ApiErrorBody };

/** Accept evidence only for the selected beach. Failed/insufficient forecasts cannot produce
 * a coloured risk estimate, except for an explicit confirmed critical-hazard override. */
export function liveEvidenceForBeach(beachId: string, resource: MapRiskResource): LiveEvidence | null {
  const assessment = resource.kind === 'ok' ? resource.data?.assessment : resource.kind === 'error' ? resource.body?.assessment : undefined;
  if (!assessment || assessment.beachId !== beachId || !Array.isArray(assessment.reasons) ||
      !assessment.reasons.every(reason => typeof reason === 'string') ||
      !['red', 'orange', 'yellow', 'green', 'gray'].includes(assessment.level)) return null;
  const authorityEntered = assessment.provenance === 'authority-entered' && assessment.assessmentStatus === 'override' && assessment.level === 'red';
  const unavailable = resource.kind !== 'ok' || assessment.assessmentStatus === 'insufficient-evidence' ||
    assessment.provenance === 'unavailable';
  const level = authorityEntered ? 'red' : unavailable ? 'gray' : assessment.level === 'yellow' ? 'orange' : assessment.level;
  const modelTime = resource.kind === 'ok' ? resource.data.evidence?.modelTime : null;
  return {
    level,
    reasons: assessment.reasons,
    modelTime: typeof modelTime === 'string' && Number.isFinite(Date.parse(modelTime)) ? modelTime : null,
    authorityEntered,
  };
}

export function mapPresentation(model: BeachMapModel, resource: MapRiskResource) {
  if (model.mode === 'demo') {
    return {
      title: 'Demonstration mode',
      detail: model.zones.some(zone => zone.source === 'simulated')
        ? 'Simulated sections · not real conditions. Live model overlay is hidden.'
        : 'No simulated sections available. Live model overlay is hidden.',
      retry: false,
    };
  }
  const live = liveEvidenceForBeach(model.beachId, resource);
  const indicator = model.zones.find(zone => zone.id === `live-model-${model.beachId}`);
  const retry = resource.kind === 'error';
  if (live?.authorityEntered) {
    return { title: 'Live mode · confirmed hazard', detail: indicator
      ? 'Confirmed critical hazard record · beach-wide indicator, not a surveyed boundary.'
      : 'Confirmed critical hazard record · mapped overlay unavailable.', retry };
  }
  if (resource.kind === 'loading') {
    return { title: 'Live mode · loading', detail: 'Requesting the beach-wide modelled forecast. No current model overlay yet.', retry: false };
  }
  if (!live || resource.kind === 'error') {
    return { title: 'Live mode · forecast unavailable', detail: 'No usable current forecast. Unknown does not mean safe.', retry };
  }
  if (!indicator) {
    return { title: 'Live mode · overlay unavailable', detail: 'Assessment received, but suitable coastal overlay geometry is unavailable.', retry: false };
  }
  if (displayLevel(indicator).level === 'gray') {
    return { title: 'Live mode · unassessed', detail: 'Insufficient current evidence for a risk estimate. Gray is not an indication of safety.', retry: false };
  }
  return { title: 'Live mode · modelled forecast', detail: 'Beach-wide provisional indicator · not a direct measurement or a safe-swimming boundary.', retry: false };
}
