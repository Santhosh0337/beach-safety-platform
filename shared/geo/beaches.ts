import { getRegion } from './states.js';

/**
 * Central beach registry: the single source of truth for beach identity and location, used by the
 * visitor page, the authority dashboard, the marine API and the reports API.
 *
 * COVERAGE IS NOT DATA COVERAGE. A beach appearing here means only that its name and an approximate
 * reference point are known. It does not mean the beach has verified hazards, advisories,
 * facilities, safety zones or an operational risk assessment. This is an initial directory, not a
 * complete catalogue of India's beaches.
 *
 * Location accuracy:
 * - 'verified'    : the reference point was checked against an independent source.
 * - 'approximate' : a reference point for the beach area (good to roughly a kilometre). Verify it
 *                   against an authoritative gazetteer before any operational use.
 * No coordinates are invented to fill gaps: beaches whose position could not be stated with
 * reasonable confidence are not listed.
 */

export type LocationAccuracy = 'verified' | 'approximate';

export interface Beach {
  id: string;
  name: string;
  /** ISO 3166-2:IN code of the state or Union Territory. */
  stateCode: string;
  /** Display name of the state or UT (kept in sync with `stateCode`; checked by tests). */
  state: string;
  unionTerritory: boolean;
  district: string;
  city?: string;
  lat: number;
  lng: number;
  zoom: number;
  waterBody: string;
  locationAccuracy: LocationAccuracy;
  /**
   * True when the marine forecast API is configured to request modelled data for this point.
   * Whether a usable forecast actually exists is decided live by the API; nothing is assumed.
   */
  marineDataSupported: boolean;
  active: boolean;
}

export type BeachId = string;

type Entry = Omit<Beach, 'state' | 'unionTerritory' | 'zoom' | 'marineDataSupported' | 'active'> & {
  zoom?: number;
};

function build(entry: Entry): Beach {
  const region = getRegion(entry.stateCode);
  return {
    ...entry,
    state: region ? region.name : entry.stateCode,
    unionTerritory: region ? region.unionTerritory : false,
    zoom: entry.zoom ?? 15,
    marineDataSupported: true,
    active: true,
  };
}

const BAY = 'Bay of Bengal';
const ARABIAN = 'Arabian Sea';

export const BEACHES: readonly Beach[] = [
  // Andhra Pradesh (the two original monitoring stations come first and keep their ids)
  build({ id: 'rushikonda', name: 'Rushikonda Beach', stateCode: 'AP', district: 'Visakhapatnam', city: 'Visakhapatnam', lat: 17.7825, lng: 83.3851, waterBody: BAY, locationAccuracy: 'verified' }),
  build({ id: 'rk-beach', name: 'RK Beach', stateCode: 'AP', district: 'Visakhapatnam', city: 'Visakhapatnam', lat: 17.7142, lng: 83.3236, waterBody: BAY, locationAccuracy: 'verified' }),
  build({ id: 'yarada', name: 'Yarada Beach', stateCode: 'AP', district: 'Visakhapatnam', city: 'Visakhapatnam', lat: 17.657, lng: 83.275, waterBody: BAY, locationAccuracy: 'approximate' }),
  build({ id: 'suryalanka', name: 'Suryalanka Beach', stateCode: 'AP', district: 'Bapatla', lat: 15.895, lng: 80.524, waterBody: BAY, locationAccuracy: 'approximate' }),

  // Tamil Nadu
  build({ id: 'marina-chennai', name: 'Marina Beach', stateCode: 'TN', district: 'Chennai', city: 'Chennai', lat: 13.0542, lng: 80.2837, waterBody: BAY, locationAccuracy: 'verified' }),
  build({ id: 'elliots-chennai', name: "Elliot's Beach", stateCode: 'TN', district: 'Chennai', city: 'Chennai', lat: 13.0, lng: 80.2668, waterBody: BAY, locationAccuracy: 'approximate' }),
  build({ id: 'mahabalipuram', name: 'Mahabalipuram Beach', stateCode: 'TN', district: 'Chengalpattu', city: 'Mahabalipuram', lat: 12.617, lng: 80.199, waterBody: BAY, locationAccuracy: 'approximate' }),
  build({ id: 'covelong', name: 'Kovalam (Covelong) Beach', stateCode: 'TN', district: 'Chengalpattu', lat: 12.79, lng: 80.2516, waterBody: BAY, locationAccuracy: 'approximate' }),
  build({ id: 'kanyakumari', name: 'Kanyakumari Beach', stateCode: 'TN', district: 'Kanyakumari', city: 'Kanyakumari', lat: 8.078, lng: 77.541, waterBody: 'Indian Ocean', locationAccuracy: 'approximate' }),

  // Kerala
  build({ id: 'kovalam-kerala', name: 'Kovalam Beach', stateCode: 'KL', district: 'Thiruvananthapuram', city: 'Thiruvananthapuram', lat: 8.402, lng: 76.979, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'varkala', name: 'Varkala Beach', stateCode: 'KL', district: 'Thiruvananthapuram', city: 'Varkala', lat: 8.733, lng: 76.702, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'cherai', name: 'Cherai Beach', stateCode: 'KL', district: 'Ernakulam', lat: 10.142, lng: 76.178, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'alappuzha', name: 'Alappuzha Beach', stateCode: 'KL', district: 'Alappuzha', city: 'Alappuzha', lat: 9.488, lng: 76.326, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'bekal', name: 'Bekal Beach', stateCode: 'KL', district: 'Kasaragod', lat: 12.394, lng: 75.03, waterBody: ARABIAN, locationAccuracy: 'approximate' }),

  // Goa
  build({ id: 'baga', name: 'Baga Beach', stateCode: 'GA', district: 'North Goa', lat: 15.556, lng: 73.752, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'calangute', name: 'Calangute Beach', stateCode: 'GA', district: 'North Goa', lat: 15.544, lng: 73.755, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'anjuna', name: 'Anjuna Beach', stateCode: 'GA', district: 'North Goa', lat: 15.574, lng: 73.741, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'palolem', name: 'Palolem Beach', stateCode: 'GA', district: 'South Goa', lat: 15.01, lng: 74.023, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'colva', name: 'Colva Beach', stateCode: 'GA', district: 'South Goa', lat: 15.277, lng: 73.921, waterBody: ARABIAN, locationAccuracy: 'approximate' }),

  // Maharashtra
  build({ id: 'juhu', name: 'Juhu Beach', stateCode: 'MH', district: 'Mumbai Suburban', city: 'Mumbai', lat: 19.099, lng: 72.8265, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'girgaon-chowpatty', name: 'Girgaon Chowpatty', stateCode: 'MH', district: 'Mumbai City', city: 'Mumbai', lat: 18.9545, lng: 72.8136, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'alibaug', name: 'Alibaug Beach', stateCode: 'MH', district: 'Raigad', city: 'Alibag', lat: 18.641, lng: 72.872, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'ganpatipule', name: 'Ganpatipule Beach', stateCode: 'MH', district: 'Ratnagiri', lat: 17.147, lng: 73.266, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'tarkarli', name: 'Tarkarli Beach', stateCode: 'MH', district: 'Sindhudurg', lat: 16.011, lng: 73.466, waterBody: ARABIAN, locationAccuracy: 'approximate' }),

  // Karnataka
  build({ id: 'gokarna', name: 'Gokarna Beach', stateCode: 'KA', district: 'Uttara Kannada', city: 'Gokarna', lat: 14.544, lng: 74.317, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'om-beach', name: 'Om Beach', stateCode: 'KA', district: 'Uttara Kannada', city: 'Gokarna', lat: 14.52, lng: 74.318, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'murudeshwar', name: 'Murudeshwar Beach', stateCode: 'KA', district: 'Uttara Kannada', city: 'Murudeshwar', lat: 14.094, lng: 74.485, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'panambur', name: 'Panambur Beach', stateCode: 'KA', district: 'Dakshina Kannada', city: 'Mangaluru', lat: 12.95, lng: 74.81, waterBody: ARABIAN, locationAccuracy: 'approximate' }),

  // Odisha
  build({ id: 'puri', name: 'Puri Beach', stateCode: 'OD', district: 'Puri', city: 'Puri', lat: 19.7985, lng: 85.8245, waterBody: BAY, locationAccuracy: 'approximate' }),
  build({ id: 'chandrabhaga', name: 'Chandrabhaga Beach', stateCode: 'OD', district: 'Puri', city: 'Konark', lat: 19.835, lng: 86.098, waterBody: BAY, locationAccuracy: 'approximate' }),
  build({ id: 'gopalpur', name: 'Gopalpur Beach', stateCode: 'OD', district: 'Ganjam', city: 'Gopalpur', lat: 19.2575, lng: 84.908, waterBody: BAY, locationAccuracy: 'approximate' }),

  // West Bengal
  build({ id: 'digha', name: 'Digha Beach', stateCode: 'WB', district: 'Purba Medinipur', city: 'Digha', lat: 21.6267, lng: 87.547, waterBody: BAY, locationAccuracy: 'approximate' }),
  build({ id: 'bakkhali', name: 'Bakkhali Beach', stateCode: 'WB', district: 'South 24 Parganas', city: 'Bakkhali', lat: 21.564, lng: 88.265, waterBody: BAY, locationAccuracy: 'approximate' }),

  // Gujarat
  build({ id: 'mandvi', name: 'Mandvi Beach', stateCode: 'GJ', district: 'Kutch', city: 'Mandvi', lat: 22.827, lng: 69.331, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'somnath', name: 'Somnath Beach', stateCode: 'GJ', district: 'Gir Somnath', city: 'Somnath', lat: 20.889, lng: 70.399, waterBody: ARABIAN, locationAccuracy: 'approximate' }),
  build({ id: 'dwarka', name: 'Dwarka Beach', stateCode: 'GJ', district: 'Devbhumi Dwarka', city: 'Dwarka', lat: 22.238, lng: 68.964, waterBody: ARABIAN, locationAccuracy: 'approximate' }),

  // Union Territories
  build({ id: 'radhanagar', name: 'Radhanagar Beach', stateCode: 'AN', district: 'South Andaman', city: 'Havelock Island', lat: 11.984, lng: 92.948, waterBody: 'Andaman Sea', locationAccuracy: 'approximate' }),
  build({ id: 'corbyns-cove', name: "Corbyn's Cove Beach", stateCode: 'AN', district: 'South Andaman', city: 'Port Blair', lat: 11.643, lng: 92.749, waterBody: 'Andaman Sea', locationAccuracy: 'approximate' }),
  build({ id: 'puducherry-promenade', name: 'Promenade Beach', stateCode: 'PY', district: 'Puducherry', city: 'Puducherry', lat: 11.934, lng: 79.836, waterBody: BAY, locationAccuracy: 'approximate' }),
  build({ id: 'kadmat', name: 'Kadmat Island Beach', stateCode: 'LD', district: 'Lakshadweep', lat: 11.23, lng: 72.78, waterBody: 'Laccadive Sea', locationAccuracy: 'approximate' }),
];

export const DEFAULT_BEACH_ID: BeachId = 'rushikonda';
export const DEFAULT_STATE_CODE = 'AP';

export function getBeach(id: string): Beach | undefined {
  return BEACHES.find((beach) => beach.id === id && beach.active);
}

export function isRegisteredBeachId(id: unknown): id is BeachId {
  return typeof id === 'string' && getBeach(id) !== undefined;
}

/** Active beaches registered for one state or UT, sorted by name. Empty for regions with none. */
export function getBeachesForState(stateCode: string): Beach[] {
  return BEACHES.filter((beach) => beach.active && beach.stateCode === stateCode).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

export function countBeachesByState(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const beach of BEACHES) {
    if (!beach.active) continue;
    counts[beach.stateCode] = (counts[beach.stateCode] ?? 0) + 1;
  }
  return counts;
}

/** Case-insensitive search over name, district and city, optionally inside one state. */
export function searchBeaches(query: string, stateCode?: string): Beach[] {
  const needle = query.trim().toLowerCase();
  return BEACHES.filter((beach) => {
    if (!beach.active) return false;
    if (stateCode && beach.stateCode !== stateCode) return false;
    if (needle === '') return true;
    return [beach.name, beach.district, beach.city ?? ''].some((text) => text.toLowerCase().includes(needle));
  });
}
