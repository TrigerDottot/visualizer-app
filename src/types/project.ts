export type AspectRatio = "16:9" | "4:3" | "1:1";
export type Fps = 24 | 30 | 60;
export type QualityPreset = "ultrabaja" | "baja" | "media" | "alta" | "maxima";
export type SpectrumPreset = "bars" | "blocks" | "points" | "dots" | "lines" | "area" | "radial";

export type Gradient = { start: string; end: string; angle: number };
export type GradientStop = { color: string };
export type VisualizerType = "spectrum" | "oscillator" | "kaleidoscope";

type VisualizerBase = {
  id: string;
  name: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  inclination: number;
  sensitivity: number;
  maxHeight: number;
  responseSpeed: number;
  opacity: number;
  color: string;
  gradient: GradientStop[];
  gradientAngle: number;
  useGradient: boolean;
  shadow: number;
  blur: number;
};

export type SpectrumVisualizerLayer = VisualizerBase & {
  type: "spectrum";
  preset: SpectrumPreset;
  count: number;
  size: number;
  barWidth: number;
  barSpacing: number;
  blockGap: number;
  blockRounding: number;
  blockHeight: number;
  mirror: boolean;
  minFrequency: number;
  maxFrequency: number;
  riseSmoothing: number;
  fallSmoothing: number;
};

export type OscillatorVisualizerLayer = VisualizerBase & {
  type: "oscillator";
  source: "waveform" | "fft";
  amplitude: number;
  lineWidth: number;
  samples: number;
};

export type KaleidoscopeVisualizerLayer = VisualizerBase & {
  type: "kaleidoscope";
  segments: number;
  radius: number;
  reflectionDepth: number;
  audioResponse: number;
};

export type VisualizerLayer =
  | SpectrumVisualizerLayer
  | OscillatorVisualizerLayer
  | KaleidoscopeVisualizerLayer;

export type AudioLayer = {
  type: "audio";
  name: string;
  fileName: string | null;
  dataUrl: string | null;
  duration: number;
  start: number;
  end: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
};

export type BackgroundLayer = {
  type: "background";
  name: string;
  fileName: string | null;
  dataUrl: string | null;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  opacity: number;
  brightness: number;
  contrast: number;
  saturation: number;
  texture: { enabled: boolean; pattern: "grid" | "dots" | "lines"; size: number; spacing: number; opacity: number; color: string; angle: number };
};

export type SpectrumLayer = {
  type: "spectrum";
  name: string;
  preset: SpectrumPreset;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  inclination: number;
  count: number;
  size: number;
  barWidth: number;
  barSpacing: number;
  blockGap: number;
  blockRounding: number;
  blockHeight: number;
  mirror: boolean;
  minFrequency: number;
  maxFrequency: number;
  sensitivity: number;
  maxHeight: number;
  riseSmoothing: number;
  fallSmoothing: number;
  responseSpeed: number;
  opacity: number;
  color: string;
  gradient: Gradient;
  useGradient: boolean;
  shadow: number;
  blur: number;
};

export type TextLayer = {
  type: "text";
  id: string;
  name: string;
  text: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  letterSpacing: number;
  shadow: number;
  blur: number;
  reactive: boolean;
};

export type ProjectState = {
  version: 1;
  name: string;
  aspectRatio: AspectRatio;
  fps: Fps;
  quality: QualityPreset;
  audio: AudioLayer;
  background: BackgroundLayer;
  spectrum: SpectrumLayer;
  /** @deprecated Compatibility mirror for older renderer/UI code. New saves use visualizers. */
  visualizers: VisualizerLayer[];
  texts: TextLayer[];
};

const visualizerId = () => crypto.randomUUID();

export const defaultVisualizer = (type: VisualizerType): VisualizerLayer => {
  const shared: VisualizerBase = {
    id: visualizerId(),
    name: type === "spectrum" ? "Espectro" : type === "oscillator" ? "Oscilador" : "Kaleidoscopio",
    x: 50, y: 72, scale: 1, rotation: 0, inclination: 0,
    sensitivity: 0.7, maxHeight: 180, responseSpeed: 0.7, opacity: 1,
    color: "#7dd3fc", gradient: [{ color: "#7dd3fc" }, { color: "#c084fc" }],
    gradientAngle: 90, useGradient: true, shadow: 12, blur: 0,
  };
  if (type === "oscillator") {
    return { ...shared, type, y: 50, source: "waveform", amplitude: 1, lineWidth: 2, samples: 256, sensitivity: 0.7, maxHeight: 180, responseSpeed: 0.7 };
  }
  if (type === "kaleidoscope") return { ...shared, type, y: 50, segments: 8, radius: 0.75, reflectionDepth: 3, audioResponse: 0.7 };
  return {
    ...shared, type, preset: "bars", count: 64, size: 18, barWidth: 0.86, barSpacing: 0.14,
    blockGap: 2, blockRounding: 0, blockHeight: 6, mirror: false, minFrequency: 20,
    maxFrequency: 20000, riseSmoothing: 0.65, fallSmoothing: 0.35,
  };
};

export const defaultProject = (): ProjectState => {
  const spectrum: SpectrumLayer = {
    type: "spectrum", name: "Espectro", preset: "bars", x: 50, y: 72, scale: 1, rotation: 0, inclination: 0,
    count: 64, size: 18, barWidth: 0.86, barSpacing: 0.14, blockGap: 2, blockRounding: 0, blockHeight: 6, mirror: false,
    minFrequency: 20, maxFrequency: 20000, sensitivity: 0.7, maxHeight: 180,
    riseSmoothing: 0.65, fallSmoothing: 0.35, responseSpeed: 0.7,
    opacity: 1, color: "#7dd3fc", gradient: { start: "#7dd3fc", end: "#c084fc", angle: 90 }, useGradient: true, shadow: 12, blur: 0,
  };
  return ({
  version: 1,
  name: "Proyecto sin título",
  aspectRatio: "16:9",
  fps: 30,
  quality: "media",
  audio: { type: "audio", name: "Audio", fileName: null, dataUrl: null, duration: 0, start: 0, end: 0, volume: 1, fadeIn: 0, fadeOut: 0 },
  background: {
    type: "background", name: "Imagen de fondo", fileName: null, dataUrl: null, x: 50, y: 50, scale: 1, rotation: 0,
    flipX: false, flipY: false, opacity: 1, brightness: 1, contrast: 1, saturation: 1,
    texture: { enabled: false, pattern: "grid", size: 12, spacing: 24, opacity: 0.25, color: "#ffffff", angle: 0 },
  },
  spectrum,
  visualizers: [defaultVisualizer("spectrum")],
  texts: [],
  });
};
