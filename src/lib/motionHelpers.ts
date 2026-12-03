/**
 * Pure formatting and geometry helpers for the MiuHealth Glass Motion System.
 * Decoupled from DOM/React so they can be deterministically unit-tested.
 */

export interface FormatNumberOptions {
  prefix?: string;
  suffix?: string;
  decimals?: number;
  compactK?: boolean;
}

export function formatAnimatedNumber(
  val: number,
  options: FormatNumberOptions = {}
): string {
  const { prefix = '', suffix = '', decimals = 0, compactK = false } = options;
  const safeVal = Number.isFinite(val) ? val : 0;

  if (compactK && Math.abs(safeVal) >= 1000) {
    const kVal = safeVal / 1000;
    const kDec = decimals > 0 ? decimals : 1;
    return `${prefix}${kVal.toFixed(kDec)}k${suffix}`;
  }

  const formatted = safeVal.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });

  return `${prefix}${formatted}${suffix}`;
}

export function clampRatio(value: number, max: number = 100): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(1, Math.max(0, value / max));
}

/**
 * Computes the (x, y) tip position along a top semicircle arc from (cx - r, cy) to (cx + r, cy)
 * for ratio in [0, 1].
 * At ratio = 0 -> angle = PI (leftmost end: cx - r, cy)
 * At ratio = 0.5 -> angle = PI/2 (top apex: cx, cy - r)
 * At ratio = 1 -> angle = 0 (rightmost end: cx + r, cy)
 */
export function computeSemicircleKnobPosition(
  ratio: number,
  cx: number,
  cy: number,
  radius: number
): { x: number; y: number; angleDeg: number } {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0));
  const theta = Math.PI * (1 - clamped); // PI -> 0
  const x = cx + radius * Math.cos(theta);
  const y = cy - radius * Math.sin(theta);
  const angleDeg = 180 * clamped;
  return { x, y, angleDeg };
}
