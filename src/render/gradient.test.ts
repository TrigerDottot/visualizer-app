import { describe, expect, it, vi } from "vitest";
import {
  createGradientStyle,
  moveGradientStop,
  normalizeGradientStops,
  removeGradientStop,
} from "./gradient";
import type { GradientStop } from "../types/project";

const stops: GradientStop[] = [
  { color: "#111111" },
  { color: "#222222" },
  { color: "#333333" },
];

describe("gradient stop helpers", () => {
  it("normalizes empty and single-stop input to the minimum ordered stop list", () => {
    expect(normalizeGradientStops([])).toEqual([
      { color: "#7dd3fc" },
      { color: "#c084fc" },
    ]);
    expect(normalizeGradientStops([{ color: "#111111" }])).toEqual([
      { color: "#111111" },
      { color: "#111111" },
    ]);
  });

  it("removes a stop without ever leaving fewer than two stops", () => {
    expect(removeGradientStop(stops, 1)).toEqual([
      { color: "#111111" },
      { color: "#333333" },
    ]);
    expect(removeGradientStop(stops.slice(0, 2), 0)).toEqual(stops.slice(0, 2));
    expect(removeGradientStop(stops.slice(0, 2), 1)).toEqual(stops.slice(0, 2));
  });

  it("moves a stop by changing only its list order", () => {
    expect(moveGradientStop(stops, 1, -1)).toEqual([
      { color: "#222222" },
      { color: "#111111" },
      { color: "#333333" },
    ]);
    expect(moveGradientStop(stops, 1, 1)).toEqual([
      { color: "#111111" },
      { color: "#333333" },
      { color: "#222222" },
    ]);
    expect(moveGradientStop(stops, 0, -1)).toEqual(stops);
    expect(moveGradientStop(stops, 2, 1)).toEqual(stops);
  });

  it("uses only the primary color in solid mode", () => {
    const ctx = { createLinearGradient: vi.fn() } as unknown as CanvasRenderingContext2D;

    expect(createGradientStyle(ctx, "#primary", false, stops, 45, { x: 0, y: 0, width: 100, height: 50 })).toBe("#primary");
    expect(ctx.createLinearGradient).not.toHaveBeenCalled();
  });

  it("uses every gradient stop in list order at even positions and applies the configured angle", () => {
    const gradient = { addColorStop: vi.fn() } as unknown as CanvasGradient;
    const createLinearGradient = vi.fn(() => gradient);
    const ctx = { createLinearGradient } as unknown as CanvasRenderingContext2D;

    expect(createGradientStyle(ctx, "#primary", true, stops, 90, { x: 10, y: 20, width: 100, height: 50 })).toBe(gradient);
    expect(createLinearGradient).toHaveBeenCalledWith(60, 20, 60, 70);
    expect(gradient.addColorStop).toHaveBeenNthCalledWith(1, 0, "#111111");
    expect(gradient.addColorStop).toHaveBeenNthCalledWith(2, 0.5, "#222222");
    expect(gradient.addColorStop).toHaveBeenNthCalledWith(3, 1, "#333333");
  });
});
