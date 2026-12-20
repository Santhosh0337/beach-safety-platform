import type { Rect } from './labelLayout';

export function clipOverlay(viewport: Rect, item: Rect): Rect | null {
  const rect = {
    left: Math.max(viewport.left, item.left) - viewport.left,
    top: Math.max(viewport.top, item.top) - viewport.top,
    right: Math.min(viewport.right, item.right) - viewport.left,
    bottom: Math.min(viewport.bottom, item.bottom) - viewport.top,
  };
  return rect.right > rect.left && rect.bottom > rect.top ? rect : null;
}

export function occupiedOverlaySpace(viewport: Rect, overlays: {
  title?: Rect; controls?: Rect; note?: Rect; attribution?: Rect;
}): { top: number; right: number; bottom: number } {
  const clip = (rect?: Rect) => rect ? clipOverlay(viewport, rect) : null;
  const title = clip(overlays.title);
  const controls = clip(overlays.controls);
  const note = clip(overlays.note);
  const attr = clip(overlays.attribution);
  const width = viewport.right - viewport.left;
  const height = viewport.bottom - viewport.top;
  return {
    top: title?.bottom ?? 0,
    right: controls ? width - controls.left : 0,
    bottom: Math.max(note ? height - note.top : 0, attr ? height - attr.top : 0),
  };
}
