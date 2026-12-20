/** Screen-pixel layout only. No geographic coordinates or zone geometry are changed. */
export type Pixel = { x: number; y: number };
export type Size = { width: number; height: number };
export type Rect = { left: number; top: number; right: number; bottom: number };
export type LabelInput = {
  id: string;
  anchor: Pixel;
  full: Size;
  compact: Size;
  selected?: boolean;
};
export type LabelPlacement = {
  id: string;
  variant: 'full' | 'compact';
  offset: Pixel;
  rect: Rect;
};

const gap = 6;
const anchorGap = 8;
const bounds = (p: Pixel, size: Size): Rect => ({
  left: p.x - size.width / 2, top: p.y - size.height / 2,
  right: p.x + size.width / 2, bottom: p.y + size.height / 2,
});
const intersects = (a: Rect, b: Rect): boolean =>
  a.left < b.right + gap && a.right > b.left - gap &&
  a.top < b.bottom + gap && a.bottom > b.top - gap;

export function pointObstacle(p: Pixel, radius: number): Rect {
  return bounds(p, { width: radius * 2, height: radius * 2 });
}

/** Layout labels around their own anchors; never move a polygon or a reference marker.
 * A displaced label has a short connector. If no safe location fits, omit it; the zone
 * remains selectable in the map and zone list. Selected labels get priority. */
export function layoutZoneLabels(labels: readonly LabelInput[], viewport: Size, obstacles: readonly Rect[]): LabelPlacement[] {
  const placed: LabelPlacement[] = [];
  const ordered = [...labels].sort((a, b) => Number(!!b.selected) - Number(!!a.selected) ||
    a.id.localeCompare(b.id));
  for (const label of ordered) {
    const { anchor } = label;
    if (anchor.x < 0 || anchor.y < 0 || anchor.x > viewport.width || anchor.y > viewport.height) continue;
    const otherAnchors = labels.filter(other => other.id !== label.id).map(other => pointObstacle(other.anchor, anchorGap));
    const blocked = [...obstacles, ...otherAnchors, ...placed.map(p => p.rect)];
    const candidate = (variant: 'full' | 'compact', offset: Pixel): LabelPlacement | null => {
      const size = label[variant];
      if (size.width <= 0 || size.height <= 0) return null;
      const rect = bounds({ x: anchor.x + offset.x, y: anchor.y + offset.y }, size);
      if (rect.left < gap || rect.top < gap || rect.right > viewport.width - gap || rect.bottom > viewport.height - gap ||
          blocked.some(obstacle => intersects(rect, obstacle))) return null;
      return { id: label.id, variant, offset, rect };
    };
    let result = candidate('full', { x: 0, y: 0 }) ?? candidate('compact', { x: 0, y: 0 });
    // Try nearby positions with a short perpendicular connector, before giving up.
    for (const variant of ['full', 'compact'] as const) {
      if (result) break;
      const { width, height } = label[variant];
      const x = width / 2 + 22;
      const y = height / 2 + 22;
      for (const offset of [{ x: 0, y: -y }, { x: 0, y }, { x: -x, y: 0 }, { x, y: 0 },
        { x: 0, y: -y - 24 }, { x: 0, y: y + 24 }]) {
        result = candidate(variant, offset);
        if (result) break;
      }
    }
    if (result) placed.push(result);
  }
  return placed;
}
