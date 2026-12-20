import type L from 'leaflet';
import { layoutZoneLabels, pointObstacle, type Rect } from './labelLayout';
import { clipOverlay } from './overlayLayout';

export interface MapLabelEntry {
  id: string;
  marker: L.Marker;
  pill: HTMLElement;
  line: HTMLElement;
}

/** Measure the actual rendered text and map controls, rather than estimating text width.
 * All updates are batched after Leaflet move/zoom/resize events. */
export function observeMapLabels(
  map: L.Map,
  viewport: HTMLElement,
  entries: readonly MapLabelEntry[],
  referencePoints: readonly L.LatLngExpression[],
  selectedId: string | null,
  onHidden: (count: number) => void,
): () => void {
  let frame = 0;
  let disposed = false;
  const stage = viewport.parentElement;
  const overlayElements = Array.from(stage?.querySelectorAll<HTMLElement>(
    '.ds-map__id, .ds-map__controls, .ds-map__stack, .ds-map__attr',
  ) ?? []);
  const refresh = () => {
    frame = 0;
    if (disposed) return;
    const size = map.getSize();
    const rect = viewport.getBoundingClientRect();
    const obstacles: Rect[] = overlayElements.flatMap(el => {
      const clipped = clipOverlay(rect, el.getBoundingClientRect());
      return clipped ? [clipped] : [];
    });
    obstacles.push(...referencePoints.map(p => pointObstacle(map.latLngToContainerPoint(p), 12)));
    const inputs = entries.map(entry => {
      // Visibility:hidden keeps both layouts measurable, without flashing overlapping labels.
      entry.pill.classList.remove('ds-zlabel--compact');
      const full = { width: entry.pill.offsetWidth, height: entry.pill.offsetHeight };
      entry.pill.classList.add('ds-zlabel--compact');
      const compact = { width: entry.pill.offsetWidth, height: entry.pill.offsetHeight };
      return { id: entry.id, anchor: map.latLngToContainerPoint(entry.marker.getLatLng()), full, compact,
        selected: entry.id === selectedId };
    });
    const placements = layoutZoneLabels(inputs, { width: size.x, height: size.y }, obstacles);
    const byId = new Map(placements.map(p => [p.id, p]));
    for (const entry of entries) {
      const placement = byId.get(entry.id);
      const wrapper = entry.marker.getElement();
      if (!wrapper) continue;
      wrapper.style.visibility = placement ? 'visible' : 'hidden';
      wrapper.setAttribute('aria-hidden', 'true'); // Zone details and polygon tooltips provide the same text.
      if (!placement) continue;
      entry.pill.classList.toggle('ds-zlabel--compact', placement.variant === 'compact');
      const { x, y } = placement.offset;
      entry.pill.style.left = `${x}px`;
      entry.pill.style.top = `${y}px`;
      // Draw only the exposed segment from the original anchor to the near edge of the pill.
      const distance = Math.hypot(x, y);
      const edge = x ? entry.pill.offsetWidth / 2 : entry.pill.offsetHeight / 2;
      entry.line.style.width = `${Math.max(0, distance - edge)}px`;
      entry.line.style.transform = `rotate(${Math.atan2(y, x)}rad)`;
    }
    onHidden(entries.length - placements.length);
  };
  const schedule = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(refresh);
  };
  map.on('moveend zoomend resize', schedule);
  const observer = new ResizeObserver(schedule);
  observer.observe(viewport);
  for (const el of overlayElements) observer.observe(el);
  void document.fonts?.ready.then(schedule);
  schedule();
  return () => {
    disposed = true;
    if (frame) cancelAnimationFrame(frame);
    observer.disconnect();
    map.off('moveend zoomend resize', schedule);
  };
}
