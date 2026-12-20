/** Reserve room for actual map overlays, but keep a usable fit area on small screens. */
export function fitPadding(
  width: number,
  height: number,
  occupied: { top: number; right: number; bottom: number },
): { paddingTopLeft: [number, number]; paddingBottomRight: [number, number] } {
  const edge = 28;
  const right = Math.max(edge, occupied.right + 12);
  const top = Math.max(edge, occupied.top + 12);
  const bottom = Math.max(edge, occupied.bottom + 12);
  // Never reserve more than 60% of either dimension.
  const horizontalScale = Math.min(1, width * 0.6 / (edge + right));
  const verticalScale = Math.min(1, height * 0.6 / (top + bottom));
  return {
    paddingTopLeft: [Math.floor(edge * horizontalScale), Math.floor(top * verticalScale)],
    paddingBottomRight: [Math.floor(right * horizontalScale), Math.floor(bottom * verticalScale)],
  };
}
