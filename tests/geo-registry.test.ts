import { describe, expect, it } from 'vitest';
import {
  BEACHES,
  DEFAULT_BEACH_ID,
  countBeachesByState,
  getBeach,
  getBeachesForState,
  isRegisteredBeachId,
  searchBeaches,
} from '../shared/geo/beaches';
import { REGIONS, getRegion, searchRegions } from '../shared/geo/states';

describe('states and Union Territories', () => {
  it('lists all 28 states and 8 Union Territories with unique ISO codes', () => {
    expect(REGIONS).toHaveLength(36);
    expect(REGIONS.filter((region) => !region.unionTerritory)).toHaveLength(28);
    expect(REGIONS.filter((region) => region.unionTerritory)).toHaveLength(8);
    expect(new Set(REGIONS.map((region) => region.code)).size).toBe(36);
    expect(new Set(REGIONS.map((region) => region.name)).size).toBe(36);
  });

  it('includes the regions named in the brief', () => {
    for (const name of ['Tamil Nadu', 'Kerala', 'Goa', 'Maharashtra', 'Andhra Pradesh', 'Odisha', 'West Bengal', 'Gujarat', 'Karnataka', 'Lakshadweep', 'Puducherry', 'Andaman and Nicobar Islands']) {
      expect(REGIONS.some((region) => region.name === name)).toBe(true);
    }
  });

  it('searches by name fragment and by exact code, ignoring case', () => {
    expect(searchRegions('tamil').map((region) => region.code)).toEqual(['TN']);
    expect(searchRegions('GOA').map((region) => region.code)).toEqual(['GA']);
    expect(searchRegions('kl').map((region) => region.code)).toContain('KL');
    expect(searchRegions('  ')).toHaveLength(36);
    expect(searchRegions('atlantis')).toHaveLength(0);
  });

  it('looks up a region by code', () => {
    expect(getRegion('AP')?.name).toBe('Andhra Pradesh');
    expect(getRegion('ZZ')).toBeUndefined();
  });
});

describe('beach registry', () => {
  it('has unique, URL-safe beach ids', () => {
    const ids = BEACHES.map((beach) => beach.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)).toBe(true);
    }
  });

  it('associates every beach with a real state or UT whose name is consistent', () => {
    for (const beach of BEACHES) {
      const region = getRegion(beach.stateCode);
      expect(region).toBeDefined();
      expect(beach.state).toBe(region?.name);
      expect(beach.unionTerritory).toBe(region?.unionTerritory);
      expect(beach.district.length).toBeGreaterThan(0);
      expect(beach.name.length).toBeGreaterThan(0);
    }
  });

  it('only lists beaches in regions that have a sea coast', () => {
    for (const beach of BEACHES) {
      expect(getRegion(beach.stateCode)?.coastline).toBe(true);
    }
  });

  it('has valid coordinates inside India and sensible map zoom levels', () => {
    for (const beach of BEACHES) {
      expect(Number.isFinite(beach.lat) && Number.isFinite(beach.lng)).toBe(true);
      expect(beach.lat >= 6 && beach.lat <= 37).toBe(true);
      expect(beach.lng >= 68 && beach.lng <= 98).toBe(true);
      expect(beach.zoom >= 10 && beach.zoom <= 18).toBe(true);
    }
  });

  it('has no two beaches with the same name in the same state', () => {
    const keys = BEACHES.map((beach) => `${beach.stateCode}:${beach.name}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps the two original stations with their exact ids and coordinates', () => {
    expect(DEFAULT_BEACH_ID).toBe('rushikonda');
    const rushikonda = getBeach('rushikonda');
    const rk = getBeach('rk-beach');
    expect([rushikonda?.lat, rushikonda?.lng]).toEqual([17.7825, 83.3851]);
    expect([rk?.lat, rk?.lng]).toEqual([17.7142, 83.3236]);
    expect(rushikonda?.state).toBe('Andhra Pradesh');
    expect(rk?.state).toBe('Andhra Pradesh');
  });

  it('labels location accuracy honestly: only independently checked points are "verified"', () => {
    const verified = BEACHES.filter((beach) => beach.locationAccuracy === 'verified').map((beach) => beach.id).sort();
    expect(verified).toEqual(['marina-chennai', 'rk-beach', 'rushikonda']);
    for (const beach of BEACHES) {
      expect(['verified', 'approximate']).toContain(beach.locationAccuracy);
    }
  });

  it('rejects ids that are not registered, including non-strings and object keys', () => {
    for (const bad of ['', 'nope', 'RUSHIKONDA', 'toString', '__proto__', 'constructor', undefined, null, 42, {}, ['rushikonda']]) {
      expect(isRegisteredBeachId(bad)).toBe(false);
    }
    expect(isRegisteredBeachId('rushikonda')).toBe(true);
    expect(isRegisteredBeachId('marina-chennai')).toBe(true);
  });
});

describe('state to beach selection', () => {
  it('shows only the registered beaches of the selected state', () => {
    const goa = getBeachesForState('GA');
    expect(goa.length).toBeGreaterThan(0);
    for (const beach of goa) expect(beach.stateCode).toBe('GA');

    const tn = getBeachesForState('TN');
    expect(tn.length).toBeGreaterThan(0);
    for (const beach of tn) expect(beach.stateCode).toBe('TN');
    expect(tn.map((beach) => beach.id)).not.toContain('baga');
  });

  it('switching state changes the list and never mixes states', () => {
    const ap = getBeachesForState('AP').map((beach) => beach.id);
    const kl = getBeachesForState('KL').map((beach) => beach.id);
    expect(ap).toContain('rushikonda');
    expect(kl).not.toContain('rushikonda');
    expect(ap.filter((id) => kl.includes(id))).toHaveLength(0);
  });

  it('returns an empty list, never fabricated beaches, for inland regions', () => {
    for (const code of ['DL', 'RJ', 'UP', 'BR', 'SK', 'LA', 'CH', 'HR']) {
      expect(getBeachesForState(code)).toHaveLength(0);
    }
  });

  it('returns an empty list for a coastal region with no registered beach', () => {
    expect(getRegion('DH')?.coastline).toBe(true);
    expect(getBeachesForState('DH')).toHaveLength(0);
  });

  it('counts beaches per state consistently with the list', () => {
    const counts = countBeachesByState();
    let total = 0;
    for (const [code, count] of Object.entries(counts)) {
      expect(getBeachesForState(code)).toHaveLength(count);
      total += count;
    }
    expect(total).toBe(BEACHES.length);
  });

  it('covers every state and UT the brief names', () => {
    for (const code of ['TN', 'KL', 'GA', 'MH', 'KA', 'AP', 'OD', 'WB', 'GJ', 'AN', 'PY', 'LD']) {
      expect(getBeachesForState(code).length).toBeGreaterThan(0);
    }
  });

  it('searches beaches by name, district or city, optionally within a state', () => {
    expect(searchBeaches('marina').map((beach) => beach.id)).toEqual(['marina-chennai']);
    expect(searchBeaches('visakhapatnam', 'AP').length).toBeGreaterThanOrEqual(2);
    expect(searchBeaches('visakhapatnam', 'KL')).toHaveLength(0);
    expect(searchBeaches('')).toHaveLength(BEACHES.length);
  });
});
