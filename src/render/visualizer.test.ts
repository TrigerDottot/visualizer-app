import { describe, expect, it, vi } from "vitest";
import { defaultProject, defaultVisualizer } from "../types/project";
import { renderComposition, renderVisualizer, synchronizeSpectrumVisualizer } from "./renderer";

const context = () => ({
  save: vi.fn(),
  restore: vi.fn(),
  translate: vi.fn(),
  rotate: vi.fn(),
  scale: vi.fn(),
  transform: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  stroke: vi.fn(),
  fill: vi.fn(),
  arc: vi.fn(),
  fillRect: vi.fn(),
  drawImage: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  setLineDash: vi.fn(),
}) as any;

describe("visualizer primitives", () => {
  it("renders oscillator geometry from waveform samples and clamps the sample count", () => {
    const ctx = context();
    const oscillator = defaultVisualizer("oscillator") as Extract<ReturnType<typeof defaultVisualizer>, { type: "oscillator" }>;
    oscillator.useGradient = false;
    oscillator.samples = 10_000;

    renderVisualizer(ctx, oscillator, {
      time: 0,
      width: 1000,
      height: 562,
      waveform: new Float32Array([0, 1, 0, -1]),
    });

    expect(ctx.lineTo).toHaveBeenCalled();
    expect(ctx.lineTo.mock.calls.length).toBeLessThanOrEqual(2048);
  });

  it("uses symmetric bounded kaleidoscope segments", () => {
    const ctx = context();
    const kaleidoscope = defaultVisualizer("kaleidoscope") as Extract<ReturnType<typeof defaultVisualizer>, { type: "kaleidoscope" }>;
    kaleidoscope.segments = 10_000;
    renderVisualizer(ctx, kaleidoscope, { time: 0, width: 800, height: 600 });

    expect(ctx.rotate.mock.calls.length).toBeGreaterThan(2);
    expect(ctx.rotate.mock.calls.length).toBeLessThanOrEqual(258);
  });

  it("selects solid or ordered gradient style", () => {
    const ctx = context();
    const oscillator = defaultVisualizer("oscillator") as Extract<ReturnType<typeof defaultVisualizer>, { type: "oscillator" }>;
    oscillator.useGradient = false;
    renderVisualizer(ctx, oscillator, { time: 0, width: 800, height: 600 });
    expect(ctx.createLinearGradient).not.toHaveBeenCalled();

    oscillator.useGradient = true;
    renderVisualizer(ctx, oscillator, { time: 0, width: 800, height: 600 });
    expect(ctx.createLinearGradient).toHaveBeenCalled();
  });

  it("renders a deterministic kaleidoscope without audio", () => {
    const first = context();
    const second = context();
    const kaleidoscope = defaultVisualizer("kaleidoscope") as Extract<ReturnType<typeof defaultVisualizer>, { type: "kaleidoscope" }>;
    renderVisualizer(first, kaleidoscope, { time: 100, width: 800, height: 600 });
    renderVisualizer(second, kaleidoscope, { time: 100, width: 800, height: 600 });
    expect(first.lineTo.mock.calls).toEqual(second.lineTo.mock.calls);
  });

  it("applies position, rotation, scale, and horizontal shear", () => {
    const ctx = context();
    const oscillator = defaultVisualizer("oscillator") as Extract<ReturnType<typeof defaultVisualizer>, { type: "oscillator" }>;
    oscillator.x = 25;
    oscillator.y = 30;
    oscillator.rotation = 20;
    oscillator.scale = 1.5;
    oscillator.inclination = 12;

    renderVisualizer(ctx, oscillator, { time: 0, width: 1000, height: 500 });

    expect(ctx.translate).toHaveBeenCalledWith(250, 150);
    expect(ctx.rotate).toHaveBeenCalledWith(expect.closeTo(20 * Math.PI / 180));
    expect(ctx.scale).toHaveBeenCalledWith(1.5, 1.5);
    expect(ctx.transform).toHaveBeenCalledWith(1, 0, expect.closeTo(Math.tan(12 * Math.PI / 180)), 1, 0, 0);
  });

  it("applies spectrum placement exactly once", () => {
    const ctx = context();
    const spectrum = defaultVisualizer("spectrum");

    renderVisualizer(ctx, spectrum, { time: 0, width: 1000, height: 562.5 });

    expect(ctx.translate).toHaveBeenCalledTimes(1);
    expect(ctx.translate).toHaveBeenCalledWith(500, 405);
  });

  it("renders visualizers in collection order", () => {
    const ctx = context();
    const project = defaultProject();
    project.visualizers = [defaultVisualizer("oscillator"), defaultVisualizer("kaleidoscope")];
    renderComposition(ctx, project, 0, 800, 600);
    expect(ctx.save.mock.calls.length).toBeGreaterThanOrEqual(5);
  });

  it("keeps the first spectrum visualizer synchronized with legacy spectrum edits", () => {
    const project = defaultProject();
    const nextSpectrum = { ...project.spectrum, count: 12, color: "#ff0000" };
    const synchronized = synchronizeSpectrumVisualizer(project, nextSpectrum);
    expect(synchronized.visualizers[0]).toMatchObject({ type: "spectrum", count: 12, color: "#ff0000" });
  });

  it("passes waveform samples through composition rendering to an oscillator", () => {
    const ctx = context();
    const project = defaultProject();
    project.visualizers = [defaultVisualizer("oscillator")];
    renderComposition(ctx, project, 0, 800, 600, undefined, 44100, 512, new Float32Array([0, 1, -1]));
    expect(ctx.lineTo).toHaveBeenCalled();
    expect(ctx.lineTo.mock.calls.some(([, y]: [number, number]) => y > 0)).toBe(true);
  });

  it("creates a transformed background surface for kaleidoscope composition", () => {
    const backgroundContext = context();
    vi.stubGlobal("Image", class {
      complete = true;
      naturalWidth = 100;
      width = 100;
      height = 100;
      src = "";
    });
    vi.stubGlobal("OffscreenCanvas", class {
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        return backgroundContext;
      }
    });

    const ctx = context();
    const project = defaultProject();
    project.background.dataUrl = "data:image/png;base64,ready";
    project.visualizers = [defaultVisualizer("kaleidoscope")];
    renderComposition(ctx, project, 0, 800, 600);
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 600);
    vi.unstubAllGlobals();
  });

  it("uses the deterministic audio-reactive radial fallback without a background image", () => {
    const constructor = vi.fn(function (this: { getContext: () => CanvasRenderingContext2D }) {
      this.getContext = () => context();
    });
    vi.stubGlobal("OffscreenCanvas", constructor);
    const project = defaultProject();
    project.visualizers = [defaultVisualizer("kaleidoscope")];
    const first = context();
    const second = context();

    renderComposition(first, project, 100, 800, 600, new Uint8Array([0, 255]));
    renderComposition(second, project, 100, 800, 600, new Uint8Array([0, 255]));

    expect(constructor).not.toHaveBeenCalled();
    expect(first.lineTo.mock.calls).toEqual(second.lineTo.mock.calls);
    expect(first.lineTo.mock.calls.length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("does not allocate an offscreen surface for non-kaleidoscope compositions", () => {
    const constructor = vi.fn(function (this: { getContext: () => CanvasRenderingContext2D }) {
      this.getContext = () => context();
    });
    vi.stubGlobal("OffscreenCanvas", constructor);
    const project = defaultProject();
    project.visualizers = [defaultVisualizer("spectrum")];

    renderComposition(context(), project, 0, 800, 600);

    expect(constructor).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("reuses the cached offscreen surface across repeated kaleidoscope frames", () => {
    const constructor = vi.fn(function (this: { getContext: () => CanvasRenderingContext2D }) {
      this.getContext = () => context();
    });
    vi.stubGlobal("OffscreenCanvas", constructor);
    const project = defaultProject();
    project.background.dataUrl = "data:image/png;base64,ready";
    vi.stubGlobal("Image", class {
      complete = true;
      naturalWidth = 100;
      width = 100;
      height = 100;
      src = "";
    });
    project.visualizers = [defaultVisualizer("kaleidoscope")];

    renderComposition(context(), project, 0, 801, 600);
    renderComposition(context(), project, 16, 801, 600);

    expect(constructor).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("does not cache an incomplete imported background and rebuilds after image readiness", () => {
    const backgroundContext = context();
    const image = { complete: false, naturalWidth: 0, width: 100, height: 100, src: "" };
    vi.stubGlobal("Image", class {
      constructor() {
        return image;
      }
    });
    const constructor = vi.fn(function (this: { getContext: () => CanvasRenderingContext2D }) {
      this.getContext = () => backgroundContext;
    });
    vi.stubGlobal("OffscreenCanvas", constructor);
    const project = defaultProject();
    project.background.dataUrl = "data:image/png;base64,incomplete";
    project.visualizers = [defaultVisualizer("kaleidoscope")];

    renderComposition(context(), project, 0, 802, 600);
    expect(constructor).not.toHaveBeenCalled();

    image.complete = true;
    image.naturalWidth = 100;
    renderComposition(context(), project, 16, 802, 600);
    expect(constructor).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("does not stringify the embedded background data URL for cache keys", () => {
    const constructor = vi.fn(function (this: { getContext: () => CanvasRenderingContext2D }) {
      this.getContext = () => context();
    });
    vi.stubGlobal("OffscreenCanvas", constructor);
    const stringify = vi.spyOn(JSON, "stringify");
    const project = defaultProject();
    project.visualizers = [defaultVisualizer("kaleidoscope")];

    renderComposition(context(), project, 0, 803, 600);
    renderComposition(context(), project, 16, 803, 600);

    expect(stringify).not.toHaveBeenCalled();
    stringify.mockRestore();
    vi.unstubAllGlobals();
  });
});
