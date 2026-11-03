/**
 * All 28 states and 8 Union Territories of India, as the selectable regions of the platform.
 *
 * Codes follow ISO 3166-2:IN. `coastline` records whether the state or UT has a sea coast.
 * It is a geographic fact used only to word empty states accurately. It does not mean that any
 * beach in that region is registered or has safety data.
 */

export interface Region {
  code: string;
  name: string;
  unionTerritory: boolean;
  coastline: boolean;
}

const state = (code: string, name: string, coastline = false): Region => ({
  code,
  name,
  unionTerritory: false,
  coastline,
});
const ut = (code: string, name: string, coastline = false): Region => ({
  code,
  name,
  unionTerritory: true,
  coastline,
});

export const REGIONS: readonly Region[] = [
  state('AP', 'Andhra Pradesh', true),
  state('AR', 'Arunachal Pradesh'),
  state('AS', 'Assam'),
  state('BR', 'Bihar'),
  state('CG', 'Chhattisgarh'),
  state('GA', 'Goa', true),
  state('GJ', 'Gujarat', true),
  state('HR', 'Haryana'),
  state('HP', 'Himachal Pradesh'),
  state('JH', 'Jharkhand'),
  state('KA', 'Karnataka', true),
  state('KL', 'Kerala', true),
  state('MP', 'Madhya Pradesh'),
  state('MH', 'Maharashtra', true),
  state('MN', 'Manipur'),
  state('ML', 'Meghalaya'),
  state('MZ', 'Mizoram'),
  state('NL', 'Nagaland'),
  state('OD', 'Odisha', true),
  state('PB', 'Punjab'),
  state('RJ', 'Rajasthan'),
  state('SK', 'Sikkim'),
  state('TN', 'Tamil Nadu', true),
  state('TS', 'Telangana'),
  state('TR', 'Tripura'),
  state('UP', 'Uttar Pradesh'),
  state('UT', 'Uttarakhand'),
  state('WB', 'West Bengal', true),
  ut('AN', 'Andaman and Nicobar Islands', true),
  ut('CH', 'Chandigarh'),
  ut('DH', 'Dadra and Nagar Haveli and Daman and Diu', true),
  ut('DL', 'Delhi'),
  ut('JK', 'Jammu and Kashmir'),
  ut('LA', 'Ladakh'),
  ut('LD', 'Lakshadweep', true),
  ut('PY', 'Puducherry', true),
];

export function getRegion(code: string): Region | undefined {
  return REGIONS.find((region) => region.code === code);
}

/** Case-insensitive name or code search. An empty query returns every region. */
export function searchRegions(query: string): Region[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [...REGIONS];
  return REGIONS.filter(
    (region) => region.name.toLowerCase().includes(needle) || region.code.toLowerCase() === needle,
  );
}
