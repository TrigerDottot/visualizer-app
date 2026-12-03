import { createGradientStyle } from "./gradient";
import type { ProjectState, VisualizerLayer, OscillatorVisualizerLayer, KaleidoscopeVisualizerLayer, SpectrumVisualizerLayer } from "../types/project";

const dimensions = (aspect: ProjectState["aspectRatio"], width: number) => ({
  width, height: aspect === "16:9" ? Math.round(width * 9 / 16) : aspect === "4:3" ? Math.round(width * 3 / 4) : width,
});

export function renderComposition(ctx: CanvasRenderingContext2D, project: ProjectState, time: number, width: number, height: number, frequencies?: Uint8Array, sampleRate = 44100, fftSize = 1024, waveform?: Float32Array | Uint8Array) {
  const scaleX = width / 1000;
  const scaleY = height / 562.5;
  const visualizers = project.visualizers?.length ? project.visualizers : [legacySpectrum(project.spectrum)];
  const needsBackgroundSurface = visualizers.some((visualizer) => visualizer.type === "kaleidoscope");
  ctx.save();
  ctx.fillStyle = "#090b12";
  ctx.fillRect(0, 0, width, height);
  const backgroundCanvas = needsBackgroundSurface ? getCachedBackgroundCanvas(project, width, height) : undefined;
  if (backgroundCanvas) {
    ctx.drawImage(backgroundCanvas, 0, 0, width, height);
  } else {
    renderBackground(ctx, project, width, height);
  }
  for (const visualizer of visualizers) {
    renderVisualizer(ctx, visualizer, {
      time, width, height, frequencies, waveform, sampleRate, fftSize, scaleX, scaleY, backgroundCanvas,
    });
  }

  for (const text of project.texts) {
    ctx.save();
    ctx.translate(text.x * width / 100, text.y * height / 100);
    ctx.rotate(text.rotation * Math.PI / 180);
    ctx.globalAlpha = text.opacity;
    const audioPulse = text.reactive && frequencies && frequencies.length > 0
      ? 1 + ((frequencies[0] + frequencies[Math.min(1, frequencies.length - 1)]) / (2 * 255)) * 0.25
      : 1;
    const finalScale = text.scale * audioPulse;
    ctx.font = `${text.fontSize * Math.min(scaleX, scaleY) * finalScale}px ${text.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,.8)";
    ctx.shadowBlur = text.shadow;
    if (text.blur > 0) {
      ctx.filter = `blur(${text.blur}px)`;
    }
    if (text.letterSpacing && "letterSpacing" in ctx) {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = `${text.letterSpacing * Math.min(scaleX, scaleY)}px`;
    }
    ctx.fillStyle = text.color;
    ctx.fillText(text.text, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

export function synchronizeSpectrumVisualizer(project: ProjectState, spectrum: ProjectState["spectrum"]): ProjectState {
  const visualizers = project.visualizers?.map((visualizer, index) => {
    if (index !== 0 || visualizer.type !== "spectrum") return visualizer;
    return legacySpectrum({ ...spectrum, name: visualizer.name });
  }) ?? [];
  return { ...project, spectrum, visualizers };
}

export type VisualizerRenderContext = {
  time: number;
  width: number;
  height: number;
  frequencies?: Uint8Array;
  waveform?: Float32Array | Uint8Array;
  sampleRate?: number;
  fftSize?: number;
  scaleX?: number;
  scaleY?: number;
  /** Optional already transformed/filtered background image for kaleidoscope sampling. */
  backgroundCanvas?: CanvasImageSource;
};

const legacySpectrum = (s: ProjectState["spectrum"]): SpectrumVisualizerLayer => ({
  id: "legacy-spectrum",
  type: "spectrum",
  name: s.name,
  x: s.x, y: s.y, scale: s.scale, rotation: s.rotation, inclination: s.inclination,
  sensitivity: s.sensitivity, maxHeight: s.maxHeight, responseSpeed: s.responseSpeed,
  opacity: s.opacity, color: s.color,   gradient: [{ color: s.gradient.start }, { color: s.gradient.end }], gradientAngle: s.gradient.angle,
  useGradient: s.useGradient, shadow: s.shadow, blur: s.blur, preset: s.preset, count: s.count,
  size: s.size, barWidth: s.barWidth, barSpacing: s.barSpacing, blockGap: s.blockGap,
  blockRounding: s.blockRounding, blockHeight: s.blockHeight, mirror: s.mirror,
  minFrequency: s.minFrequency, maxFrequency: s.maxFrequency,
  riseSmoothing: s.riseSmoothing, fallSmoothing: s.fallSmoothing,
});

function createBackgroundCanvas(project: ProjectState, width: number, height: number): CanvasImageSource | undefined {
  let canvas: HTMLCanvasElement | OffscreenCanvas | undefined;
  if (typeof OffscreenCanvas !== "undefined") canvas = new OffscreenCanvas(width, height);
  else if (typeof document !== "undefined") {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
  }
  const backgroundContext = canvas?.getContext("2d") as CanvasRenderingContext2D | null;
  if (!backgroundContext) return undefined;
  renderBackground(backgroundContext, project, width, height);
  return canvas;
}

export function renderVisualizer(ctx: CanvasRenderingContext2D, visualizer: VisualizerLayer, context: VisualizerRenderContext): void {
  const sx = context.scaleX ?? context.width / 1000;
  const sy = context.scaleY ?? context.height / 562.5;
  ctx.save();
  ctx.translate(visualizer.x * context.width / 100, visualizer.y * context.height / 100);
  ctx.rotate(visualizer.rotation * Math.PI / 180);
  ctx.scale(visualizer.scale, visualizer.scale);
  ctx.transform(1, 0, Math.tan(visualizer.inclination * Math.PI / 180), 1, 0, 0);
  ctx.globalAlpha = visualizer.opacity;
  ctx.shadowColor = "rgba(0,0,0,.8)";
  ctx.shadowBlur = visualizer.shadow;
  const style = createGradientStyle(ctx, visualizer.color, visualizer.useGradient, visualizer.gradient, visualizer.gradientAngle, {
    x: -500 * sx, y: -281.25 * sy, width: 1000 * sx, height: 562.5 * sy,
  });
  ctx.fillStyle = style;
  ctx.strokeStyle = style;
  if (visualizer.blur > 0) ctx.filter = `blur(${visualizer.blur}px)`;
  if (visualizer.type === "spectrum") {
    drawSpectrum(ctx, visualizer, context);
  } else if (visualizer.type === "oscillator") {
    drawOscillator(ctx, visualizer, context);
  } else {
    drawKaleidoscope(ctx, visualizer, context);
  }
  ctx.restore();
}

function drawSpectrum(ctx: CanvasRenderingContext2D, visualizer: SpectrumVisualizerLayer, context: VisualizerRenderContext) {
  renderSpectrumLayer(ctx, visualizer, context.time, context.frequencies, context.sampleRate ?? 44100, context.fftSize ?? 1024);
}

function drawOscillator(ctx: CanvasRenderingContext2D, visualizer: OscillatorVisualizerLayer, context: VisualizerRenderContext) {
  const source = visualizer.source === "fft" ? context.frequencies : context.waveform;
  const values = source && source.length ? source : undefined;
  const count = Math.min(2048, Math.max(2, Math.floor(visualizer.samples)));
  const amplitude = Math.max(0, visualizer.amplitude) * Math.max(1, visualizer.maxHeight);
  ctx.lineWidth = Math.max(0.1, visualizer.lineWidth);
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const x = -500 + i * 1000 / Math.max(1, count - 1);
    const index = values ? Math.floor(i * (values.length - 1) / Math.max(1, count - 1)) : 0;
    const raw = values?.[index];
    const normalized = raw === undefined
      ? Math.sin(context.time * 0.004 + i * 0.08) * 0.35
      : visualizer.source === "fft" ? (raw / 255 - 0.5) * 2 : normalizeWaveform(raw);
    const y = -normalized * amplitude;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function normalizeWaveform(value: number): number {
  return value > 1 ? (value / 255 - 0.5) * 2 : Math.max(-1, Math.min(1, value));
}

function drawKaleidoscope(ctx: CanvasRenderingContext2D, visualizer: KaleidoscopeVisualizerLayer, context: VisualizerRenderContext) {
  const segments = Math.min(128, Math.max(2, Math.floor(visualizer.segments)));
  const depth = Math.min(8, Math.max(1, Math.floor(visualizer.reflectionDepth)));
  const response = Math.max(0, Math.min(1, visualizer.audioResponse));
  const audio = context.frequencies?.length ? context.frequencies[0] / 255 : 0;
  const radius = Math.max(1, Math.min(Math.min(context.width, context.height) / 2, Math.min(1, Math.max(0, visualizer.radius)) * Math.min(context.width, context.height) / 2 * (1 + audio * response)));
  const background = context.backgroundCanvas;
  if (background && "clip" in ctx) {
    for (let layer = 0; layer < depth; layer++) {
      const layerRadius = radius * (1 - layer / (depth + 1));
      for (let segment = 0; segment < segments; segment++) {
        const angle = segment * Math.PI * 2 / segments;
        ctx.save();
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, layerRadius, -Math.PI / segments, Math.PI / segments);
        ctx.closePath();
        ctx.clip();
        ctx.scale(segment % 2 ? -1 : 1, 1);
        ctx.drawImage(background, -context.width / 2, -context.height / 2, context.width, context.height);
        ctx.restore();
      }
    }
    return;
  }
  for (let segment = 0; segment < segments; segment++) {
    const angle = segment * Math.PI * 2 / segments;
    const sample = context.frequencies?.length
      ? context.frequencies[Math.floor(segment * context.frequencies.length / segments)] / 255
      : 0;
    const pulse = 1 + sample * response * 0.35;
    ctx.save();
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(radius * pulse, 0);
    ctx.stroke();
    ctx.restore();
  }
}
const imageCache = new Map<string, HTMLImageElement>();
const backgroundCanvasCache = new Map<string, CanvasImageSource>();
const backgroundRevision = new WeakMap<object, number>();
let nextBackgroundRevision = 1;
const MAX_BACKGROUND_CANVAS_CACHE_ENTRIES = 8;

function getCachedBackgroundCanvas(project: ProjectState, width: number, height: number): CanvasImageSource | undefined {
  if (!isBackgroundReady(project)) return undefined;
  const key = `${width}x${height}:${getBackgroundRevision(project.background)}`;
  const cached = backgroundCanvasCache.get(key);
  if (cached) {
    backgroundCanvasCache.delete(key);
    backgroundCanvasCache.set(key, cached);
    return cached;
  }
  const canvas = createBackgroundCanvas(project, width, height);
  if (!canvas) return undefined;
  backgroundCanvasCache.set(key, canvas);
  while (backgroundCanvasCache.size > MAX_BACKGROUND_CANVAS_CACHE_ENTRIES) {
    const oldestKey = backgroundCanvasCache.keys().next().value;
    if (oldestKey === undefined) break;
    backgroundCanvasCache.delete(oldestKey);
  }
  return canvas;
}

function getBackgroundRevision(background: ProjectState["background"]): number {
  const existing = backgroundRevision.get(background);
  if (existing !== undefined) return existing;
  const next = nextBackgroundRevision++;
  backgroundRevision.set(background, next);
  return next;
}

function getBackgroundImage(dataUrl: string): HTMLImageElement {
  let image = imageCache.get(dataUrl);
  if (!image) {
    image = new Image();
    image.src = dataUrl;
    imageCache.set(dataUrl, image);
  }
  return image;
}

function isBackgroundReady(project: ProjectState): boolean {
  const dataUrl = project.background.dataUrl;
  if (!dataUrl) return false;
  const image = getBackgroundImage(dataUrl);
  return image.complete && image.naturalWidth > 0;
}

function renderBackground(ctx: CanvasRenderingContext2D, project: ProjectState, width: number, height: number) {
  const layer = project.background;
  if (layer.dataUrl) {
    const image = getBackgroundImage(layer.dataUrl);
    if (!image.complete || image.naturalWidth === 0) return;
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.filter = `brightness(${layer.brightness}) contrast(${layer.contrast}) saturate(${layer.saturation})`;
    ctx.translate(layer.x * width / 100, layer.y * height / 100);
    ctx.rotate(layer.rotation * Math.PI / 180);
    ctx.scale((layer.flipX ? -1 : 1) * layer.scale, (layer.flipY ? -1 : 1) * layer.scale);
    const ratio = Math.max(width / image.width, height / image.height);
    ctx.drawImage(image, -image.width * ratio / 2, -image.height * ratio / 2, image.width * ratio, image.height * ratio);
    ctx.restore();
  }
  const t = layer.texture;
  if (t.enabled) {
    ctx.save();
    ctx.globalAlpha = t.opacity;
    ctx.strokeStyle = t.color;
    ctx.fillStyle = t.color;
    ctx.translate(width / 2, height / 2);
    ctx.rotate(t.angle * Math.PI / 180);
    if (t.pattern === "dots") {
      for (let x = -width; x < width; x += t.spacing) for (let y = -height; y < height; y += t.spacing) ctx.fillRect(x, y, t.size, t.size);
    } else {
      for (let x = -width; x < width; x += t.spacing) {
        ctx.beginPath();
        ctx.moveTo(x, -height);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      if (t.pattern === "grid") for (let y = -height; y < height; y += t.spacing) {
        ctx.beginPath();
        ctx.moveTo(-width, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export function renderSpectrumWithAudio(ctx: CanvasRenderingContext2D, project: ProjectState, time: number, sx: number, sy: number, frequencies?: Uint8Array, sampleRate = 44100, fftSize = 1024) {
  const visualizer = legacySpectrum(project.spectrum);
  renderVisualizer(ctx, visualizer, {
    time,
    width: 1000 / sx,
    height: 562.5 / sy,
    frequencies,
    sampleRate,
    fftSize,
    scaleX: sx,
    scaleY: sy,
  });
}

function renderSpectrumLayer(ctx: CanvasRenderingContext2D, s: SpectrumVisualizerLayer, time: number, frequencies?: Uint8Array, sampleRate = 44100, fftSize = 1024) {
  const count = Math.max(4, s.count);
  const width = 1000;
  const points = buildSpectrumPoints(
    getFrequencySlice(frequencies, sampleRate, fftSize, s.minFrequency, s.maxFrequency),
    count,
    width,
    s.maxHeight,
    time,
    s.maxHeight,
  );
  const slot = width / count;
  const barWidth = Math.max(1, slot * Math.min(1, Math.max(0.05, s.barWidth * (1 - s.barSpacing))));
  for (let i = 0; i < count; i++) {
    const { x, y } = points[i];
    if (s.preset === "bars") {
      ctx.fillRect(x - barWidth / 2, 0, barWidth, y);
      if (s.mirror) ctx.fillRect(x - barWidth / 2, 0, barWidth, -y);
    } else if (s.preset === "blocks") {
      drawBlocks(ctx, x, y, barWidth, s.blockGap, s.blockHeight, s.blockRounding, s.mirror);
    } else if (s.preset === "points" || s.preset === "dots") {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, s.size / 3), 0, Math.PI * 2);
      ctx.fill();
    } else if (s.preset === "area") {
      if (i === 0) {
        ctx.beginPath();
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
      if (i === count - 1) {
        ctx.lineTo(x, 0);
        ctx.lineTo(points[0].x, 0);
        ctx.closePath();
        ctx.fill();
      }
    } else if (s.preset === "radial") {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      const radius = Math.max(20, width * 0.22);
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      ctx.lineTo(Math.cos(angle) * (radius - y), Math.sin(angle) * (radius - y));
      ctx.stroke();
    } else {
      if (i === 0) {
        ctx.beginPath();
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
  }
  if (s.preset === "lines") ctx.stroke();
  if (s.preset === "radial") ctx.stroke();
}

function drawBlocks(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, gap: number, blockHeight: number, rounding: number, mirror: boolean) {
  const height = Math.abs(y);
  const count = Math.min(64, Math.max(1, Math.ceil(height / Math.max(1, blockHeight))));
  const unit = Math.max(1, blockHeight - gap);
  ctx.beginPath();
  for (let block = 0; block < count; block++) {
    const blockY = -(block + 1) * blockHeight + gap;
    const blockHeightActual = Math.min(unit, height - block * blockHeight);
    if (blockHeightActual <= 0) continue;
    appendRoundedRect(ctx, x - width / 2, blockY, width, blockHeightActual, rounding);
    if (mirror) appendRoundedRect(ctx, x - width / 2, -blockY - blockHeightActual, width, blockHeightActual, rounding);
  }
  ctx.fill();
}

function appendRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  if (r === 0) ctx.rect(x, y, width, height);
  else {
    ctx.roundRect(x, y, width, height, r);
  }
}

export function getFrequencySlice(frequencies: Uint8Array | undefined, sampleRate: number, fftSize: number, minFrequency: number, maxFrequency: number) {
  if (!frequencies || frequencies.length === 0) return undefined;
  const binWidth = sampleRate / fftSize;
  const start = Math.min(frequencies.length - 1, Math.max(0, Math.floor(minFrequency / binWidth)));
  const end = Math.max(start + 1, Math.min(frequencies.length, Math.ceil(maxFrequency / binWidth)));
  return frequencies.slice(start, end);
}

export function buildSpectrumPoints(frequencies: Uint8Array | undefined, count: number, width: number, amplitude: number, time = 0, maxHeight = amplitude) {
  return Array.from({ length: count }, (_, i) => {
    const x = -width / 2 + i * width / Math.max(1, count - 1);
    const audioValue = frequencies?.[Math.floor(i * (frequencies.length - 1) / Math.max(1, count - 1))];
    const wave = audioValue === undefined ? (Math.sin(time * 0.004 + i * 0.31) + 1) / 2 : audioValue / 255;
    return { x, y: -Math.min(maxHeight, wave * amplitude) };
  });
}

export function applySpectrumResponse(target: number, previous: number, riseSmoothing: number, fallSmoothing: number, sensitivity = 1) {
  const smoothing = target >= previous ? riseSmoothing : fallSmoothing;
  const smoothingFactor = 0.02 + Math.min(1, Math.max(0, smoothing)) * 0.98;
  const sensitivityFactor = 0.1 + Math.min(1, Math.max(0, sensitivity)) * 0.9;
  const alpha = Math.min(1, smoothingFactor * sensitivityFactor);
  return previous + (target - previous) * alpha;
}

export function smoothSpectrumData(current: Uint8Array, previous: Uint8Array | undefined, riseSmoothing: number, fallSmoothing: number, sensitivity: number) {
  if (!previous || previous.length !== current.length) return current.slice();
  return Uint8Array.from(current, (value, index) => Math.round(applySpectrumResponse(value, previous[index], riseSmoothing, fallSmoothing, sensitivity)));
}

export { dimensions };
