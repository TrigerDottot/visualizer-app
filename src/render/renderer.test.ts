import { describe, expect, it } from "vitest";
import { applySpectrumResponse, buildSpectrumPoints, getFrequencySlice } from "./renderer";

describe("spectrum geometry", () => {
  it("builds a continuous line from all frequency samples", () => {
    const points = buildSpectrumPoints(new Uint8Array([0, 128, 255]), 3, 1000, 100);

    expect(points).toHaveLength(3);
    expect(points[0].x).toBe(-500);
    expect(points[1].x).toBe(0);
    expect(points[2].x).toBe(500);
    expect(points[0].y).toBeCloseTo(0);
    expect(points[1].y).toBeCloseTo(-50.2, 1);
    expect(points[2].y).toBeCloseTo(-100);
  });

  it("maps the configured frequency range to the complete visualizer width", () => {
    const slice = getFrequencySlice(new Uint8Array([0, 64, 128, 192, 255]), 4, 8, 1, 2);

    expect(slice).toEqual(new Uint8Array([128, 192]));
  });

  it("uses separate rise and fall response values for spectrum motion", () => {
    expect(applySpectrumResponse(1, 0, 0.25, 0.5)).toBeGreaterThan(0.25);
    expect(applySpectrumResponse(0, 1, 0.25, 0.5)).toBeCloseTo(0.49);
    expect(applySpectrumResponse(1, 0, 0, 1)).toBeLessThan(0.1);
  });

  it("caps the signal height independently from response speed", () => {
    const points = buildSpectrumPoints(new Uint8Array([255]), 1, 1000, 100, 0, 40);

    expect(points[0].y).toBe(-40);
  });
});
