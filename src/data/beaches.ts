// The beach registry lives in shared/geo/beaches.ts so the server and the frontend use one source of truth.
export {
  BEACHES,
  DEFAULT_BEACH_ID,
  DEFAULT_STATE_CODE,
  countBeachesByState,
  getBeach,
  getBeachesForState,
  isRegisteredBeachId,
  searchBeaches,
} from '../../shared/geo/beaches';
