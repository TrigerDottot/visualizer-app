export type AudioRange = { start: number; end: number };

export function validateAudioRange(range: AudioRange, duration: number): string | null {
  if (!Number.isFinite(duration) || duration <= 0) return "El audio no tiene una duración válida.";
  if (!Number.isFinite(range.start) || !Number.isFinite(range.end)) return "El rango debe contener tiempos válidos.";
  if (range.start < 0 || range.end > duration) return "El rango debe estar dentro de la duración del audio.";
  if (range.end <= range.start) return "El final debe ser posterior al inicio.";
  return null;
}

export function getFinalPreviewRange(range: AudioRange): AudioRange {
  return { start: Math.max(range.start, range.end - 10), end: range.end };
}

export function getInitialPreviewRange(range: AudioRange, previewSeconds = 5): AudioRange {
  return { start: range.start, end: Math.min(range.end, range.start + previewSeconds) };
}

export function isSupportedAudio(file: File): boolean {
  return file.type === "audio/wav" || file.type === "audio/mpeg" || /\.(wav|mp3)$/i.test(file.name);
}
