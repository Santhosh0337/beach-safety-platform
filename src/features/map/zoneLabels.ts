import { pointInRing, ringCentre, type Position } from '../../../shared/geo/shoreline';
import { displayLevel, type BeachZone, type ZoneLevel } from '../../../shared/geo/zones';

/** Short wording drawn on the map. Meaning never rests on colour alone. */
export const ZONE_STATUS_SHORT: Record<ZoneLevel, string> = {
  green: 'Lower assessed risk',
  yellow: 'Caution',
  orange: 'Elevated',
  red: 'High risk',
  gray: 'Unassessed',
};

export interface ZoneLabelParts {
  /** Section letter (A, B, C, D), or null for a beach-wide zone. */
  id: string | null;
  status: string;
  simulated: boolean;
  /** Text for screen readers. */
  ariaLabel: string;
}

export function zoneLabelParts(zone: BeachZone): ZoneLabelParts {
  const { level } = displayLevel(zone);
  const simulated = zone.source === 'simulated';
  const beachWide = zone.source === 'live-model' || zone.source === 'authority';
  const id = zone.section ?? null;
  const status = beachWide ? `Beach-wide · ${ZONE_STATUS_SHORT[level]}` : ZONE_STATUS_SHORT[level];
  const ariaLabel = `${simulated ? 'Simulated. ' : ''}${id ? `Zone ${id}. ` : ''}${status}.`;
  return { id, status, simulated, ariaLabel };
}

/** Where to put a zone's label, as [latitude, longitude] (Leaflet order). */
export function zoneLabelPoint(zone: BeachZone): [number, number] | null {
  const ring = zone.geometry.type === 'Polygon' ? zone.geometry.coordinates[0] : zone.geometry.coordinates[0]?.[0];
  if (!ring || ring.length < 4) return null;
  const points = ring as Position[];
  const centre = ringCentre(points);
  if (pointInRing(centre,points)) return [centre[1],centre[0]];
  // A centroid can lie outside a curved band. Pick an interior point on a horizontal scanline.
  const ys = [...new Set(points.map(p=>p[1]))].sort((a,b)=>a-b);
  let best: { point: Position; width: number } | null = null;
  for (let k=1;k<ys.length;k+=1) {
    const y=(ys[k-1]+ys[k])/2;
    const crossings: number[]=[];
    for (let i=1;i<points.length;i+=1) {
      const [a,b]=[points[i-1],points[i]];
      if ((a[1]>y)!==(b[1]>y)) crossings.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));
    }
    crossings.sort((a,b)=>a-b);
    for (let i=1;i<crossings.length;i+=2) {
      const width=crossings[i]-crossings[i-1];
      const point: Position=[(crossings[i]+crossings[i-1])/2,y];
      if (width>0 && (!best||width>best.width) && pointInRing(point,points)) best={point,width};
    }
  }
  return best ? [best.point[1],best.point[0]] : null;
}
