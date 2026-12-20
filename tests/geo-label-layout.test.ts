import { describe, expect, it } from 'vitest';
import { layoutZoneLabels, pointObstacle, type LabelInput, type Rect } from '../src/features/map/labelLayout';

const view = { width: 800, height: 440 };
const label = (id: string, x: number, y: number, selected = false): LabelInput => ({
  id, anchor: { x, y }, full: { width: 160, height: 24 }, compact: { width: 90, height: 42 }, selected,
});
const overlap = (a: Rect, b: Rect) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe('map zone label layout', () => {
  it('keeps an unblocked label centred on the geographic anchor', () => {
    const [result] = layoutZoneLabels([label('A', 200, 200)], view, []);
    expect(result.variant).toBe('full');
    expect(result.offset).toEqual({ x: 0, y: 0 });
  });
  it('keeps the shoreline reference marker clear of a live label', () => {
    const marker = pointObstacle({ x: 400, y: 220 }, 12);
    const [result] = layoutZoneLabels([label('live', 400, 220)], view, [marker]);
    expect(result).toBeDefined();
    expect(overlap(result.rect, marker)).toBe(false);
    expect(result.offset).not.toEqual({ x: 0, y: 0 });
  });
  it('lays out four tightly packed Om Beach-like labels without overlaps', () => {
    const labels = [label('D', 220, 215), label('C', 320, 222), label('B', 400, 205), label('A', 490, 202)];
    const results = layoutZoneLabels(labels, view, [pointObstacle({ x: 335, y: 240 }, 12)]);
    expect(results).toHaveLength(4);
    for (const a of results) for (const b of results) {
      if (a.id !== b.id) expect(overlap(a.rect, b.rect)).toBe(false);
    }
  });
  it('uses the compact form when the full label would obscure another anchor', () => {
    const [result] = layoutZoneLabels([label('A', 200, 200), label('B', 268, 200)], view, []);
    expect(result.variant).toBe('compact');
    expect(result.offset).toEqual({ x: 0, y: 0 });
  });
  it('avoids controls and edges on a narrow map', () => {
    const viewport = { width: 300, height: 260 };
    const obstacles = [{ left: 0, top: 0, right: 220, bottom: 64 }, { left: 250, top: 0, right: 300, bottom: 210 }];
    const result = layoutZoneLabels([label('A', 150, 72), label('B', 220, 155)], viewport, obstacles);
    expect(result).toHaveLength(2);
    for (const { rect } of result) {
      expect(rect.left).toBeGreaterThanOrEqual(6);
      expect(rect.right).toBeLessThanOrEqual(294);
      expect(rect.top).toBeGreaterThanOrEqual(6);
      expect(rect.bottom).toBeLessThanOrEqual(254);
      expect(obstacles.every(obstacle => !overlap(rect, obstacle))).toBe(true);
    }
  });
  it('omits labels instead of covering the map or pretending an offscreen zone is visible', () => {
    expect(layoutZoneLabels([label('off', -20, 50), label('blocked', 50, 50)], { width: 100, height: 100 },
      [{ left: 0, top: 0, right: 100, bottom: 100 }])).toEqual([]);
  });
  it('prioritises selection and is deterministic even if input order changes', () => {
    const labels = [label('B', 400, 200, true), label('A', 400, 200)];
    const first = layoutZoneLabels(labels, view, []);
    expect(first[0].id).toBe('B');
    expect(layoutZoneLabels([...labels].reverse(), view, [])).toEqual(first);
  });
});
