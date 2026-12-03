import {
  defaultProject,
  defaultVisualizer,
  type GradientStop,
  type ProjectState,
  type SpectrumLayer,
  type VisualizerLayer,
  type VisualizerType,
} from "../types/project";

const isRecord = (value: unknown): value is Record<string, any> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const mergeObject = <T extends Record<string, any>>(defaults: T, value: unknown): T => {
  if (!isRecord(value)) return structuredClone(defaults);
  const result: Record<string, any> = structuredClone(defaults);
  for (const [key, incoming] of Object.entries(value)) {
    if (isRecord(result[key]) && isRecord(incoming)) result[key] = mergeObject(result[key], incoming);
    else if (incoming !== undefined) result[key] = incoming;
  }
  return result as T;
};

const legacyGradient = (value: unknown, fallback: GradientStop[]): GradientStop[] => {
  if (Array.isArray(value)) {
    const stops = value.filter((stop): stop is Record<string, unknown> => isRecord(stop) && typeof stop.color === "string")
      .map((stop) => ({ color: stop.color as string }));
    return stops.length >= 2 ? stops : structuredClone(fallback);
  }
  if (isRecord(value) && typeof value.start === "string" && typeof value.end === "string") {
    return [{ color: value.start }, { color: value.end }];
  }
  return structuredClone(fallback);
};

const normalizeVisualizer = (value: unknown, type: VisualizerType): VisualizerLayer => {
  const defaults = defaultVisualizer(type);
  const merged = mergeObject(defaults, value);
  merged.type = type;
  merged.gradient = legacyGradient(isRecord(value) ? value.gradient : undefined, defaults.gradient);
  const legacyAngle = isRecord(value) && isRecord(value.gradient) && typeof value.gradient.angle === "number"
    ? value.gradient.angle
    : undefined;
  if (typeof merged.gradientAngle !== "number" && legacyAngle !== undefined) merged.gradientAngle = legacyAngle;
  if (legacyAngle !== undefined && (!isRecord(value) || value.gradientAngle === undefined)) merged.gradientAngle = legacyAngle;
  return merged;
};

const visualizerToSpectrum = (visualizer: VisualizerLayer, fallback: SpectrumLayer): SpectrumLayer => {
  const next = structuredClone(fallback);
  const source = visualizer as Record<string, unknown>;
  for (const key of ["name", "x", "y", "scale", "rotation", "inclination", "sensitivity", "maxHeight", "responseSpeed", "opacity", "color", "useGradient", "shadow", "blur", "preset", "count", "size", "barWidth", "barSpacing", "blockGap", "blockRounding", "blockHeight", "mirror", "minFrequency", "maxFrequency", "riseSmoothing", "fallSmoothing"]) {
    if (source[key] !== undefined) (next as Record<string, unknown>)[key] = source[key];
  }
  if (Array.isArray(visualizer.gradient) && visualizer.gradient.length >= 2) {
    next.gradient = {
      start: visualizer.gradient[0].color,
      end: visualizer.gradient[visualizer.gradient.length - 1].color,
      angle: visualizer.gradientAngle,
    };
  }
  return next;
};

export function migrateProject(input: unknown): ProjectState {
  const defaults = defaultProject();
  const raw = isRecord(input) ? input : {};
  const base = mergeObject(defaults, raw);
  const rawVisualizers = Array.isArray(raw.visualizers) ? raw.visualizers : [];
  const legacy = raw.spectrum;
  const visualizers = rawVisualizers.length
    ? rawVisualizers.map((value) => normalizeVisualizer(value, isRecord(value) && (value.type === "oscillator" || value.type === "kaleidoscope") ? value.type : "spectrum"))
    : [normalizeVisualizer(legacy, "spectrum")];

  base.visualizers = visualizers.length ? visualizers : [defaultVisualizer("spectrum")];
  base.spectrum = visualizerToSpectrum(base.visualizers[0], mergeObject(defaults.spectrum, legacy));
  base.texts = Array.isArray(raw.texts)
    ? raw.texts.filter(isRecord).map((text) => mergeObject(defaults.texts[0] ?? {
      type: "text", id: crypto.randomUUID(), name: "Texto", text: "Tu texto aquí", fontFamily: "sans-serif",
      fontSize: 64, color: "#ffffff", x: 50, y: 18, scale: 1, rotation: 0, opacity: 1,
      letterSpacing: 0, shadow: 8, blur: 0, reactive: false,
    }, text))
    : [];
  return base;
}
