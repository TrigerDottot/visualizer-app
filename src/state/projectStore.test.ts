import { describe, expect, it } from "vitest";
import { createProjectStore } from "./projectStore";
import { defaultProject, defaultVisualizer } from "../types/project";
import { migrateProject } from "./projectMigration";

describe("project state", () => {
  it("creates the required default layers and export settings", () => {
    const project = defaultProject();
    expect(project.audio.type).toBe("audio");
    expect(project.background.type).toBe("background");
    expect(project.spectrum.preset).toBe("bars");
    expect(project.spectrum.maxFrequency).toBe(20000);
    expect(project.spectrum.barSpacing).toBeGreaterThanOrEqual(0);
    expect(project.spectrum.maxHeight).toBeGreaterThan(0);
    expect(project.spectrum.riseSmoothing).toBeGreaterThanOrEqual(0);
    expect(project.spectrum.fallSmoothing).toBeGreaterThanOrEqual(0);
    expect(project.texts).toEqual([]);
    expect(project.aspectRatio).toBe("16:9");
    expect(project.fps).toBe(30);
  });

  it("undoes and redoes global project changes", () => {
    const store = createProjectStore();
    store.update({ ...store.project, aspectRatio: "1:1" });
    expect(store.project.aspectRatio).toBe("1:1");
    store.undo();
    expect(store.project.aspectRatio).toBe("16:9");
    store.redo();
    expect(store.project.aspectRatio).toBe("1:1");
  });

  it("creates independent defaults for all visualizer types", () => {
    const spectrum = defaultVisualizer("spectrum");
    const oscillator = defaultVisualizer("oscillator");
    const kaleidoscope = defaultVisualizer("kaleidoscope");

    expect(spectrum).toMatchObject({
      type: "spectrum", preset: "bars", count: 64, minFrequency: 20, maxFrequency: 20000,
    });
    expect(oscillator).toMatchObject({
      type: "oscillator", source: "waveform", amplitude: 1, lineWidth: 2, samples: 256,
    });
    expect(kaleidoscope).toMatchObject({
      type: "kaleidoscope", segments: 8, radius: 0.75, reflectionDepth: 3, audioResponse: 0.7,
    });
    expect(new Set([spectrum.id, oscillator.id, kaleidoscope.id]).size).toBe(3);
    expect(spectrum.gradientAngle).toBe(90);
  });

  it("migrates each visualizer type with required type-specific defaults", () => {
    const migrated = migrateProject({
      visualizers: [
        { type: "spectrum", count: 20 },
        { type: "oscillator", source: "fft" },
        { type: "kaleidoscope", segments: 12 },
      ],
    });

    expect(migrated.visualizers).toHaveLength(3);
    expect(migrated.visualizers[0]).toMatchObject({ type: "spectrum", count: 20, preset: "bars", minFrequency: 20 });
    expect(migrated.visualizers[1]).toMatchObject({
      type: "oscillator", source: "fft", amplitude: 1, lineWidth: 2, samples: 256,
    });
    expect(migrated.visualizers[2]).toMatchObject({
      type: "kaleidoscope", segments: 12, radius: 0.75, reflectionDepth: 3, audioResponse: 0.7,
    });
  });

  it("migrates a legacy spectrum while preserving its values and filling nested defaults", () => {
    const migrated = migrateProject({
      version: 1,
      name: "Legacy",
      aspectRatio: "1:1",
      fps: 24,
      quality: "alta",
      spectrum: {
        type: "spectrum",
        name: "Custom spectrum",
        preset: "lines",
        count: 32,
        minFrequency: 80,
        maxFrequency: 12000,
        x: 25,
        y: 65,
        scale: 1.4,
        rotation: 12,
      },
    });

    expect(migrated.visualizers).toHaveLength(1);
    expect(migrated.visualizers[0]).toMatchObject({
      type: "spectrum",
      name: "Custom spectrum",
      preset: "lines",
      count: 32,
      minFrequency: 80,
      maxFrequency: 12000,
      x: 25,
      y: 65,
      scale: 1.4,
      rotation: 12,
    });
    expect(migrated.visualizers[0].gradient).toEqual([{ color: "#7dd3fc" }, { color: "#c084fc" }]);
    expect(migrated.visualizers[0].maxHeight).toBeGreaterThan(0);
    expect(migrated.audio.volume).toBe(1);
    expect(migrated.background.texture.pattern).toBe("grid");
  });

  it("preserves a legacy spectrum gradient angle when migrating to a visualizer", () => {
    const migrated = migrateProject({
      version: 1,
      audio: { type: "audio", name: "Audio" },
      background: { type: "background", name: "Fondo" },
      spectrum: {
        type: "spectrum",
        name: "Legacy",
        gradient: { start: "#111111", end: "#222222", angle: 37 },
      },
    });

    expect(migrated.visualizers[0]).toMatchObject({ type: "spectrum", gradientAngle: 37 });
    expect(migrated.spectrum.gradient.angle).toBe(37);
  });
});
