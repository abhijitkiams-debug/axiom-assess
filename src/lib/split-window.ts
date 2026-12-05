/**
 * The test window is narrower than 85% of the screen: snapped to half, or beside another app
 * (specs/bugs/split-screen-half-face). Use window.outerWidth, which browser zoom does not change.
 */
export function isSplitWindow(outerWidth: number, screenWidth: number): boolean {
  if (!(Number.isFinite(outerWidth) && Number.isFinite(screenWidth) && outerWidth > 0 && screenWidth > 0)) return false;
  return outerWidth < screenWidth * 0.85;
}
