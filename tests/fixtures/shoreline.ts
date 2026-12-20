import { approximateShoreline, type ShorelineLookup } from '../../shared/geo/shoreline';

/** Synthetic fixture only: models a successful mapped-geometry lookup without downloaded data. */
export const mappedFixture: ShorelineLookup = (id) => {
  const line = approximateShoreline(id);
  return line && { ...line, source: 'osm-coastline', accuracy: 'derived-from-osm', summary: 'TEST FIXTURE, not mapped data', attribution: 'Test fixture attribution' };
};
