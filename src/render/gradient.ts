import type { GradientStop } from "../types/project";

const fallbackStops: GradientStop[] = [
  { color: "#7dd3fc" },
  { color: "#c084fc" },
];

export function normalizeGradientStops(stops: GradientStop[]): GradientStop[] {
  const normalized = stops
    .filter((stop): stop is GradientStop => Boolean(stop && typeof stop.color === "string"))
    .map((stop) => ({ color: stop.color }));

  if (normalized.length === 0) return fallbackStops.map((stop) => ({ ...stop }));
  if (normalized.length === 1) return [normalized[0], { ...normalized[0] }];
  return normalized;
}

export function moveGradientStop(stops: GradientStop[], index: number, direction: -1 | 1): GradientStop[] {
  const nextIndex = index + direction;
  if (index < 0 || index >= stops.length || nextIndex < 0 || nextIndex >= stops.length) {
    return stops.map((stop) => ({ ...stop }));
  }

  const result = stops.map((stop) => ({ ...stop }));
  [result[index], result[nextIndex]] = [result[nextIndex], result[index]];
  return result;
}

export function removeGradientStop(stops: GradientStop[], index: number): GradientStop[] {
  if (stops.length <= 2 || index < 0 || index >= stops.length) {
    return stops.map((stop) => ({ ...stop }));
  }
  return stops.filter((_, stopIndex) => stopIndex !== index).map((stop) => ({ ...stop }));
}

type GradientBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function createGradientStyle(
  ctx: CanvasRenderingContext2D,
  color: string,
  useGradient: boolean,
  stops: GradientStop[],
  angle: number,
  bounds: GradientBounds,
): CanvasGradient | string {
  if (!useGradient) return color;

  const radians = angle * Math.PI / 180;
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const offsetX = Math.cos(radians) * bounds.width / 2;
  const offsetY = Math.sin(radians) * bounds.height / 2;
  const gradient = ctx.createLinearGradient(
    centerX - offsetX,
    centerY - offsetY,
    centerX + offsetX,
    centerY + offsetY,
  );
  const normalized = normalizeGradientStops(stops);
  normalized.forEach((stop, index) => {
    gradient.addColorStop(index / (normalized.length - 1), stop.color);
  });
  return gradient;
}
