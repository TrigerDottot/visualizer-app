import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";
import { createProjectStore, newTextLayer } from "./state/projectStore";
import { defaultProject, defaultVisualizer } from "./types/project";
import type { AspectRatio, Fps, QualityPreset, SpectrumPreset, ProjectState, VisualizerLayer, VisualizerType } from "./types/project";
import { renderComposition, smoothSpectrumData } from "./render/renderer";
import { getFinalPreviewRange, getInitialPreviewRange, validateAudioRange } from "./audio/audioService";
import { migrateProject } from "./state/projectMigration";
import { moveGradientStop, normalizeGradientStops, removeGradientStop } from "./render/gradient";

type LayerSelection = "audio" | "background" | `visualizer:${string}` | `text:${string}`;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const hasIdentity = (value: unknown, type: string) => isRecord(value) && value.type === type && typeof value.name === "string" && value.name.trim().length > 0;
const isSupportedVisualizer = (value: unknown) =>
  isRecord(value) &&
  (value.type === "spectrum" || value.type === "oscillator" || value.type === "kaleidoscope") &&
  typeof value.id === "string" && value.id.trim().length > 0 &&
  typeof value.name === "string" && value.name.trim().length > 0;
const validateRawProject = (value: unknown): value is Record<string, unknown> => {
  if (!isRecord(value) || value.version !== 1 || !hasIdentity(value.audio, "audio") || !hasIdentity(value.background, "background")) return false;
  if (Array.isArray(value.visualizers)) return value.visualizers.length > 0 && value.visualizers.every(isSupportedVisualizer);
  return isRecord(value.spectrum) && hasIdentity(value.spectrum, "spectrum");
};

const isTauriEnv = () => typeof window !== "undefined" && Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ || (window as unknown as { __TAURI__?: unknown }).__TAURI__);

export default function App() {
  const [store] = useState(createProjectStore);
  const [, refresh] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const previousSpectrumRef = useRef<Uint8Array | undefined>(undefined);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const cancelExportRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedLayer, setSelectedLayer] = useState<LayerSelection>(() => `visualizer:${store.project.visualizers[0].id}`);
  const [openMenu, setOpenMenu] = useState<LayerSelection | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [previewQuality, setPreviewQuality] = useState("media");
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const project = store.project;
  const update = (patch: Partial<typeof project>) => { store.update({ ...store.project, ...patch }); refresh((v) => v + 1); };
  const addVisualizer = (type: VisualizerType) => {
    const visualizer = defaultVisualizer(type);
    update({ visualizers: [...project.visualizers, visualizer] });
    setSelectedLayer(`visualizer:${visualizer.id}`);
  };
  const updateVisualizer = (id: string, patch: Partial<VisualizerLayer>) => {
    const visualizers = project.visualizers.map((visualizer) => visualizer.id === id ? { ...visualizer, ...patch } as VisualizerLayer : visualizer);
    const first = visualizers[0];
    update({ visualizers, spectrum: first?.type === "spectrum" ? { ...project.spectrum, ...first, gradient: { start: first.gradient[0]?.color ?? project.spectrum.gradient.start, end: first.gradient.at(-1)?.color ?? project.spectrum.gradient.end, angle: first.gradientAngle } } : project.spectrum });
  };
  const removeVisualizer = (id: string) => {
    if (project.visualizers.length <= 1) return;
    const visualizers = project.visualizers.filter((visualizer) => visualizer.id !== id);
    update({ visualizers });
    if (selectedLayer === `visualizer:${id}`) setSelectedLayer(`visualizer:${visualizers[0].id}`);
  };
  useEffect(() => {
    let frame = 0;
    const draw = (time: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const ratio = project.aspectRatio === "16:9" ? 9 / 16 : project.aspectRatio === "4:3" ? 3 / 4 : 1;
        const displayWidth = Math.max(320, rect.width);
        const qualityScale = previewQuality === "baja" ? 0.5 : previewQuality === "ultrabaja" ? 0.3 : previewQuality === "media" ? 0.75 : 1;
        const width = Math.max(320, Math.round(displayWidth * qualityScale));
        const height = Math.round(width * ratio);
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const frequencies = analyserRef.current ? new Uint8Array(analyserRef.current.frequencyBinCount) : undefined;
        if (frequencies) analyserRef.current?.getByteFrequencyData(frequencies);
        const waveform = analyserRef.current ? new Float32Array(analyserRef.current.fftSize) : undefined;
        if (waveform) analyserRef.current?.getFloatTimeDomainData(waveform);
        const context = canvas.getContext("2d");
        const analyser = analyserRef.current;
        const smoothedFrequencies = frequencies
          ? smoothSpectrumData(frequencies, previousSpectrumRef.current, project.spectrum.riseSmoothing, project.spectrum.fallSmoothing, project.spectrum.sensitivity)
          : undefined;
        previousSpectrumRef.current = smoothedFrequencies;
        if (context) renderComposition(context, project, time, width, height, smoothedFrequencies, audioContextRef.current?.sampleRate, analyser?.fftSize, waveform);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [project, previewQuality]);

  useEffect(() => {
    const audio = audioRef.current;
    const AudioContextConstructor = globalThis.AudioContext;
    if (!audio || sourceRef.current || !AudioContextConstructor) return;
    const context = new AudioContextConstructor();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    sourceRef.current = context.createMediaElementSource(audio);
    sourceRef.current.connect(analyser);
    analyser.connect(context.destination);
    audioContextRef.current = context;
    analyserRef.current = analyser;
    return () => {};
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = project.audio.volume;
  }, [project.audio.volume, project.audio.dataUrl]);

  const importFile = (kind: "audio" | "background", file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (kind === "background") update({ background: { ...store.project.background, dataUrl: String(reader.result), fileName: file.name } });
      else {
        audioRef.current?.pause();
        if (audioRef.current) audioRef.current.currentTime = 0;
        previousSpectrumRef.current = undefined;
        setPlaying(false);
        const audio = new Audio(String(reader.result));
        audio.onloadedmetadata = () => update({ audio: { ...store.project.audio, dataUrl: String(reader.result), fileName: file.name, duration: audio.duration, end: audio.duration } });
      }
    };
    reader.readAsDataURL(file);
  };

  const playAudioRange = (range: { start: number; end: number }) => {
    const audio = audioRef.current;
    if (!audio || !project.audio.dataUrl) return;
    const error = validateAudioRange(range, project.audio.duration);
    if (error) { setRangeError(error); return; }
    setRangeError(null);
    audio.pause();
    audio.currentTime = range.start;
    const checkEnd = () => {
      if (audio.currentTime >= range.end) {
        audio.pause();
        audio.removeEventListener("timeupdate", checkEnd);
        setPlaying(false);
      }
    };
    audio.addEventListener("timeupdate", checkEnd);
    void audio.play();
    setPlaying(true);
  };

  const previewInitialAudio = () => {
    const range = getInitialPreviewRange({
      start: project.audio.start,
      end: project.audio.end > project.audio.start ? project.audio.end : project.audio.duration,
    });
    playAudioRange(range);
  };

  const previewFinalAudio = () => {
    const range = getFinalPreviewRange({
      start: project.audio.start,
      end: project.audio.end > project.audio.start ? project.audio.end : project.audio.duration,
    });
    playAudioRange(range);
  };

  const cancelExport = () => {
    cancelExportRef.current = true;
    if (audioRef.current) audioRef.current.pause();
    setExportStatus("Exportación cancelada.");
  };

  const exportVideo = async () => {
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    if (!canvas || !audio || !project.audio.dataUrl || project.audio.duration <= 0) {
      setExportStatus("Carga un audio válido antes de exportar.");
      return;
    }
    if (!("MediaRecorder" in window) || !canvas.captureStream) {
      setExportStatus("Este entorno no permite grabar la previsualización.");
      return;
    }

    let customPath: string | undefined = undefined;
    if (isTauriEnv()) {
      try {
        const picked = await invoke<string | null>("pick_video_export_path", { defaultName: project.name });
        if (picked === null) return;
        if (picked) customPath = picked;
      } catch {
        // proceed with default downloads path
      }
    }

    cancelExportRef.current = false;
    setExportStatus("Exportando video... 0%");
    const stream = canvas.captureStream(project.fps);
    const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      setExportStatus("No se encontró un formato de video compatible.");
      return;
    }
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { mimeType });
    const start = project.audio.start;
    const end = project.audio.end > start ? project.audio.end : project.audio.duration;
    const totalDuration = Math.max(0.1, end - start);

    try {
      const videoDataUrl = await new Promise<string>((resolve, reject) => {
        recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
        recorder.onerror = () => reject(new Error("No se pudo grabar la previsualización."));
        recorder.onstop = () => {
          if (cancelExportRef.current) {
            reject(new Error("Exportación cancelada"));
            return;
          }
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("No se pudo preparar el video."));
          reader.readAsDataURL(new Blob(chunks, { type: mimeType }));
        };
        const stopAtEnd = () => {
          if (cancelExportRef.current) {
            audio.pause();
            recorder.stop();
            audio.removeEventListener("timeupdate", stopAtEnd);
            return;
          }
          const current = audio.currentTime;
          const progressPercent = Math.min(100, Math.max(0, Math.round(((current - start) / totalDuration) * 100)));
          setExportStatus(`Exportando video... ${progressPercent}% (${formatTime(current - start)} / ${formatTime(totalDuration)})`);
          if (current >= end) {
            audio.pause();
            recorder.stop();
            audio.removeEventListener("timeupdate", stopAtEnd);
          }
        };
        audio.currentTime = start;
        audio.addEventListener("timeupdate", stopAtEnd);
        recorder.start();
        void audio.play().catch(reject);
      });

      setExportStatus("Codificando video MP4 con FFmpeg...");
      const outputPath = await invoke<string>("export_video", {
        videoDataUrl,
        audioDataUrl: project.audio.dataUrl,
        projectName: project.name,
        customPath,
        audioStart: start,
        audioDuration: totalDuration,
        fadeIn: project.audio.fadeIn,
        fadeOut: project.audio.fadeOut,
      });
      setExportStatus(`Video exportado en ${outputPath}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setExportStatus(msg === "Exportación cancelada" ? "Exportación cancelada." : `No se pudo exportar: ${msg}`);
    }
  };

  const handleSaveProject = async () => {
    if (isTauriEnv()) {
      try {
        const selectedPath = await invoke<string | null>("pick_save_project_path", { defaultName: project.name });
        if (selectedPath) {
          await invoke("save_project", { path: selectedPath, projectJson: JSON.stringify(project) });
          setExportStatus(`Proyecto guardado en ${selectedPath}`);
          return;
        }
        if (selectedPath === null) return;
      } catch {
        // Fallback to browser download if native fails
      }
    }
    downloadProject(project);
  };

  const handleNativeOpen = async () => {
    if (isTauriEnv()) {
      try {
        const selectedPath = await invoke<string | null>("pick_open_project_path");
        if (selectedPath) {
          const archive = await invoke<{ project_json: string }>("open_project", { path: selectedPath });
          const next = JSON.parse(archive.project_json);
          if (!validateRawProject(next)) throw new Error("Formato no compatible");
          const migrated = migrateProject(next);
          store.update(migrated);
          setSelectedLayer(`visualizer:${migrated.visualizers[0].id}`);
          refresh((v) => v + 1);
          setExportStatus(`Proyecto cargado desde ${selectedPath}`);
          return;
        }
      } catch {
        alert("No se pudo abrir el proyecto. El archivo no tiene un formato .vproj compatible.");
      }
    }
  };

  const loadProject = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const next = JSON.parse(String(reader.result));
        if (!validateRawProject(next)) throw new Error("Formato no compatible");
        const migrated = migrateProject(next);
        store.update(migrated);
        setSelectedLayer(`visualizer:${migrated.visualizers[0].id}`);
        refresh((v) => v + 1);
      } catch {
        alert("No se pudo abrir el proyecto. El archivo no tiene un formato .vproj compatible.");
      }
    };
    reader.readAsText(file);
  };

  const selectLayer = (selection: LayerSelection) => {
    setSelectedLayer(selection);
    setOpenMenu(null);
  };
  const renameLayer = (selection: LayerSelection) => {
    const visualizer = selection.startsWith("visualizer:") ? project.visualizers.find((item) => `visualizer:${item.id}` === selection) : undefined;
    const currentName = selection === "audio" ? project.audio.name : selection === "background" ? project.background.name : visualizer?.name ?? project.texts.find((text) => `text:${text.id}` === selection)?.name ?? "Texto";
    const nextName = window.prompt("Nombre de la capa", currentName)?.trim();
    if (!nextName) return;
    if (selection === "audio") update({ audio: { ...project.audio, name: nextName } });
    else if (selection === "background") update({ background: { ...project.background, name: nextName } });
    else if (visualizer) updateVisualizer(visualizer.id, { name: nextName });
    else update({ texts: project.texts.map((text) => `text:${text.id}` === selection ? { ...text, name: nextName } : text) });
    setOpenMenu(null);
  };

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">◈</span><strong>Visualizer App</strong><small>{project.name}</small></div>
      <nav className="toolbar">
        <button onClick={() => { const next = defaultProject(); store.update(next); setSelectedLayer(`visualizer:${next.visualizers[0].id}`); refresh((v) => v + 1); }}>Nuevo proyecto</button>
        <button onClick={() => { store.undo(); refresh((v) => v + 1); }}>Deshacer</button>
        <button onClick={() => { store.redo(); refresh((v) => v + 1); }}>Rehacer</button>
        <button onClick={() => void handleSaveProject()}>Guardar</button>
        <label className="toolbar button-label" onClick={(e) => { if (isTauriEnv()) { e.preventDefault(); void handleNativeOpen(); } }}>
          Abrir proyecto
          <input type="file" accept=".vproj,.json" hidden onChange={(e) => loadProject(e.target.files?.[0])} />
        </label>
        <button onClick={() => downloadProject({ ...project, audio: { ...project.audio, dataUrl: null, fileName: null, duration: 0, start: 0, end: 0 } })}>Guardar plantilla</button>
        <button className="primary" onClick={() => void exportVideo()} disabled={exportStatus?.startsWith("Exportando video...")}>Exportar video</button>
      </nav>
    </header>
    <section className="workspace">
      <aside className="sidebar layers-panel">
        <div className="panel-title"><span>Capas</span><div className="layer-actions"><button aria-label="Añadir visualizador" onClick={() => setOpenMenu(openMenu === "audio" ? null : "audio")}>＋</button><button aria-label="Añadir texto" onClick={() => update({ texts: [...project.texts, newTextLayer()] })}>T＋</button></div></div>
        {openMenu === "audio" && <div className="layer-menu add-visualizer-menu" role="menu"><button role="menuitem" onClick={() => { addVisualizer("oscillator"); setOpenMenu(null); }}>Oscilador</button><button role="menuitem" onClick={() => { addVisualizer("kaleidoscope"); setOpenMenu(null); }}>Kaleidoscopio</button></div>}
        <LayerButton icon="◉" name={project.audio.name} active={selectedLayer === "audio"} onClick={() => selectLayer("audio")} menuOpen={openMenu === "audio"} onMenuClick={() => setOpenMenu(openMenu === "audio" ? null : "audio")} onRename={() => renameLayer("audio")} />
        <LayerButton icon="▧" name={project.background.name} active={selectedLayer === "background"} onClick={() => selectLayer("background")} menuOpen={openMenu === "background"} onMenuClick={() => setOpenMenu(openMenu === "background" ? null : "background")} onRename={() => renameLayer("background")} />
        {project.visualizers.map((visualizer) => {
          const selection = `visualizer:${visualizer.id}` as LayerSelection;
          return <LayerButton key={visualizer.id} icon={visualizer.type === "spectrum" ? "◒" : visualizer.type === "oscillator" ? "〰" : "✣"} name={visualizer.type === "spectrum" ? `${visualizer.name} · ${visualizer.preset}` : visualizer.name} active={selectedLayer === selection} onClick={() => selectLayer(selection)} menuOpen={openMenu === selection} onMenuClick={() => setOpenMenu(openMenu === selection ? null : selection)} onRename={() => renameLayer(selection)} onRemove={() => removeVisualizer(visualizer.id)} canRemove={project.visualizers.length > 1} />;
        })}
        {project.texts.map((text) => {
          const selection = `text:${text.id}` as LayerSelection;
          return <LayerButton key={text.id} icon="T" name={text.name || text.text} active={selectedLayer === selection} onClick={() => selectLayer(selection)} menuOpen={openMenu === selection} onMenuClick={() => setOpenMenu(openMenu === selection ? null : selection)} onRename={() => renameLayer(selection)} />;
        })}
        <div className="layer-help">Arrastra archivos de audio o imagen al área central para importarlos.</div>
      </aside>
      <section className="canvas-stage">
        <div className="stage-toolbar">
          <label>Relación <select value={project.aspectRatio} onChange={(e) => update({ aspectRatio: e.target.value as AspectRatio })}><option>16:9</option><option>4:3</option><option>1:1</option></select></label>
          <label>Calidad <select value={previewQuality} onChange={(e) => setPreviewQuality(e.target.value)}><option value="ultrabaja">Ultrabaja</option><option value="baja">Baja</option><option value="media">Media</option><option value="alta">Alta</option></select></label>
          <span className="stage-status">Previsualización · ● En tiempo real</span>
        </div>
        <div className="preview-wrap" onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; importFile(f?.type.startsWith("audio") ? "audio" : "background", f); }} onDragOver={(e) => e.preventDefault()}>
          <canvas ref={canvasRef} />
          {!project.audio.dataUrl && <div className="drop-hint"><div className="drop-icon">◈</div><strong>Arrastra tu audio o imagen aquí</strong><span>o usa los botones de importación</span><div><label className="file-button">Importar audio<input type="file" accept=".wav,.mp3,audio/*" hidden onChange={(e) => importFile("audio", e.target.files?.[0])} /></label><label className="file-button secondary">Importar imagen<input type="file" accept="image/*" hidden onChange={(e) => importFile("background", e.target.files?.[0])} /></label></div></div>}
        </div>
        <div className="transport">
          <button onClick={() => { if (audioRef.current) { audioRef.current.currentTime = project.audio.start; audioRef.current.pause(); } setCurrentTime(project.audio.start); setPlaying(false); }}>■</button>
          <button className="play" onClick={() => {
            if (!audioRef.current) return;
            const error = validateAudioRange({ start: project.audio.start, end: project.audio.end }, project.audio.duration);
            if (error) { setRangeError(error); return; }
            setRangeError(null);
            if (playing) audioRef.current.pause();
            else { if (audioRef.current.currentTime < project.audio.start || audioRef.current.currentTime >= project.audio.end) audioRef.current.currentTime = project.audio.start; void audioRef.current.play(); }
            setPlaying(!playing);
          }}>{playing ? "Ⅱ" : "▶"}</button>
          <span className="timecode">{formatTime(currentTime)} / {formatTime(project.audio.end)}</span>
          <input type="range" min={project.audio.start} max={project.audio.end || 1} value={Math.min(currentTime, project.audio.end || 1)} onChange={(e) => { const time = Number(e.target.value); setCurrentTime(time); if (audioRef.current) audioRef.current.currentTime = time; }} />
          <button onClick={() => canvasRef.current?.requestFullscreen()}>⛶</button>
        </div>
        <audio ref={audioRef} src={project.audio.dataUrl ?? undefined} onTimeUpdate={(e) => { const time = e.currentTarget.currentTime; setCurrentTime(time); if (time >= project.audio.end && project.audio.end > 0) { e.currentTarget.pause(); setPlaying(false); } }} onEnded={() => setPlaying(false)} />
        {rangeError && <div className="range-error">{rangeError}</div>}
      </section>
      {exportStatus && (
        <div className="export-status" role="status" style={{ position: "fixed", bottom: 20, right: 24, zIndex: 100, padding: "10px 16px", borderRadius: 8, background: "#182030", border: "1px solid #364462", color: "#e2e8f0", fontSize: 12, boxShadow: "0 8px 24px rgba(0,0,0,0.5)", display: "flex", alignItems: "center", gap: 10 }}>
          <span>{exportStatus}</span>
          {exportStatus.startsWith("Exportando video...") && (
            <button type="button" onClick={cancelExport} style={{ padding: "3px 8px", background: "#471822", border: "1px solid #7d2639", color: "#fca5a5", borderRadius: 4, fontSize: 11 }}>
              Cancelar
            </button>
          )}
        </div>
      )}
      <aside className="sidebar properties-panel">
        <div className="panel-title"><span>Propiedades</span><span className="muted">{selectedLayer === "audio" ? "Audio" : selectedLayer === "background" ? "Imagen de fondo" : selectedLayer.startsWith("visualizer:") ? project.visualizers.find((item) => `visualizer:${item.id}` === selectedLayer)?.name : "Texto"}</span></div>
        {selectedLayer === "audio" && (
          <AudioProperties
            audio={project.audio}
            importAudio={(file) => importFile("audio", file)}
            update={(audio) => update({ audio })}
            previewInitial={previewInitialAudio}
            previewFinal={previewFinalAudio}
          />
        )}
        {selectedLayer === "background" && (
          <BackgroundProperties
            background={project.background}
            importBackground={(file) => importFile("background", file)}
            update={(background) => update({ background })}
          />
        )}
        {selectedLayer.startsWith("visualizer:") && (() => {
          const visualizer = project.visualizers.find((item) => `visualizer:${item.id}` === selectedLayer);
          return visualizer ? <VisualizerProperties visualizer={visualizer} update={(patch) => updateVisualizer(visualizer.id, patch)} /> : null;
        })()}
        {selectedLayer.startsWith("text:") && (() => {
          const text = project.texts.find((item) => `text:${item.id}` === selectedLayer);
          return text ? <TextProperties text={text} update={(next) => update({ texts: project.texts.map((item) => item.id === next.id ? next : item) })} /> : null;
        })()}
        <div className="section-label">Exportación</div>
        <div className="field-row"><label className="field"><span>FPS</span><select value={project.fps} onChange={(e) => update({ fps: Number(e.target.value) as Fps })}><option value={24}>24</option><option value={30}>30</option><option value={60}>60</option></select></label><label className="field"><span>Calidad</span><select value={project.quality} onChange={(e) => update({ quality: e.target.value as QualityPreset })}><option value="ultrabaja">Ultrabaja</option><option value="baja">Baja</option><option value="media">Media</option><option value="alta">Alta</option><option value="maxima">Máxima</option></select></label></div>
      </aside>
    </section>
  </main>;
}

function LayerButton({ icon, name, active = false, onClick, menuOpen, onMenuClick, onRename, onRemove, canRemove }: { icon: string; name: string; active?: boolean; onClick?: () => void; menuOpen: boolean; onMenuClick: () => void; onRename: () => void; onRemove?: () => void; canRemove?: boolean }) {
  return <div className={`layer-row ${active ? "active" : ""}`}>
    <button className="layer-button" onClick={onClick}><span>{icon}</span>{name}</button>
    <button className="layer-menu-button" aria-label="Abrir menú de capa" onClick={onMenuClick}>⋮</button>
    {menuOpen && <div className="layer-menu" role="menu"><button role="menuitem" onClick={onClick}>Seleccionar</button><button role="menuitem" onClick={onRename}>Renombrar</button>{onRemove && <button role="menuitem" disabled={!canRemove} onClick={onRemove}>Eliminar</button>}</div>}
  </div>;
}

function NumberField({ label, value, min, max, step = 1, onChange, ariaLabel }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; ariaLabel?: string }) {
  return <label className="field"><span>{label}</span><input aria-label={ariaLabel} type="number" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}

function RangeField({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return <label className="range-field"><span><span>{label}</span><b>{value.toFixed(2)}</b></span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}

function formatTime(seconds: number) { const m = Math.floor(seconds / 60).toString().padStart(2, "0"); const s = Math.floor(seconds % 60).toString().padStart(2, "0"); return `${m}:${s}`; }

function downloadProject(project: unknown) {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "visualizer-project.vproj";
  a.click();
  URL.revokeObjectURL(a.href);
}

function TextProperties({ text, update }: { text: ProjectState["texts"][number]; update: (text: ProjectState["texts"][number]) => void }) {
  return (
    <div className="text-properties">
      <div className="section-label">Texto seleccionado</div>
      <label className="field"><span>Nombre de capa</span><input value={text.name} onChange={(e) => update({ ...text, name: e.target.value })} /></label>
      <label className="field"><span>Contenido</span><input value={text.text} onChange={(e) => update({ ...text, text: e.target.value })} /></label>
      <label className="field"><span>Fuente</span><input value={text.fontFamily} onChange={(e) => update({ ...text, fontFamily: e.target.value })} /></label>

      <div className="section-label">Transformación</div>
      <div className="field-row">
        <NumberField label="X (%)" ariaLabel="X de texto" value={text.x} min={-100} max={200} onChange={(x) => update({ ...text, x })} />
        <NumberField label="Y (%)" ariaLabel="Y de texto" value={text.y} min={-100} max={200} onChange={(y) => update({ ...text, y })} />
      </div>
      <div className="field-row">
        <NumberField label="Escala (×)" ariaLabel="Escala de texto" value={text.scale} min={0.1} max={10} step={0.05} onChange={(scale) => update({ ...text, scale })} />
        <NumberField label="Ángulo (°)" ariaLabel="Ángulo de texto" value={text.rotation} min={-360} max={360} onChange={(rotation) => update({ ...text, rotation })} />
      </div>

      <div className="section-label">Estilo y Color</div>
      <div className="field-row">
        <NumberField label="Tamaño" value={text.fontSize} min={8} max={240} onChange={(fontSize) => update({ ...text, fontSize })} />
        <RangeField label="Opacidad" value={text.opacity} min={0} max={1} step={0.05} onChange={(opacity) => update({ ...text, opacity })} />
      </div>
      <div className="field-row">
        <NumberField label="Espaciado (px)" value={text.letterSpacing} min={-10} max={100} onChange={(letterSpacing) => update({ ...text, letterSpacing })} />
        <NumberField label="Sombra" value={text.shadow} min={0} max={80} onChange={(shadow) => update({ ...text, shadow })} />
      </div>
      <NumberField label="Desenfoque" value={text.blur} min={0} max={40} onChange={(blur) => update({ ...text, blur })} />
      <label className="color-field"><span>Color</span><input type="color" value={text.color} onChange={(e) => update({ ...text, color: e.target.value })} /></label>

      <div className="section-label">Efectos</div>
      <label className="toggle">
        <input type="checkbox" checked={text.reactive} onChange={(e) => update({ ...text, reactive: e.target.checked })} />
        <span>Reaccionar al ritmo del audio</span>
      </label>
    </div>
  );
}

function AudioProperties({
  audio,
  update,
  importAudio,
  previewInitial,
  previewFinal,
}: {
  audio: ProjectState["audio"];
  update: (audio: ProjectState["audio"]) => void;
  importAudio: (file?: File) => void;
  previewInitial?: () => void;
  previewFinal?: () => void;
}) {
  return (
    <>
      <label className="field"><span>Nombre de capa</span><input value={audio.name} onChange={(e) => update({ ...audio, name: e.target.value })} /></label>
      <label className="file-button property-file">Importar audio<input type="file" accept=".wav,.mp3,audio/*" hidden onChange={(e) => importAudio(e.target.files?.[0])} /></label>
      <div className="section-label">Rango de audio</div>
      <label className="field">
        <span>Inicio / fin (s)</span>
        <div className="field-row">
          <input aria-label="Inicio de audio" type="number" min="0" step="0.1" value={audio.start} onChange={(e) => update({ ...audio, start: Number(e.target.value) })} />
          <input aria-label="Fin de audio" type="number" min="0" step="0.1" value={audio.end} onChange={(e) => update({ ...audio, end: Number(e.target.value) })} />
        </div>
      </label>
      <div className="field-row" style={{ margin: "0 8px 16px" }}>
        <button type="button" onClick={previewInitial} style={{ flex: 1, padding: "7px 6px", fontSize: 11, background: "#161d2e", border: "1px solid #2d384e", borderRadius: 6, color: "#cbd5e1" }}>
          ▶ Escuchar inicio
        </button>
        <button type="button" onClick={previewFinal} style={{ flex: 1, padding: "7px 6px", fontSize: 11, background: "#161d2e", border: "1px solid #2d384e", borderRadius: 6, color: "#cbd5e1" }}>
          ▶ Escuchar fin
        </button>
      </div>
      <div className="section-label">Fundidos</div>
      <div className="field-row">
        <NumberField label="Fundido entrada (s)" value={audio.fadeIn} min={0} max={30} step={0.5} onChange={(fadeIn) => update({ ...audio, fadeIn })} />
        <NumberField label="Fundido salida (s)" value={audio.fadeOut} min={0} max={30} step={0.5} onChange={(fadeOut) => update({ ...audio, fadeOut })} />
      </div>
      <RangeField label="Volumen" value={audio.volume} min={0} max={1} step={0.05} onChange={(volume) => update({ ...audio, volume })} />
    </>
  );
}

function BackgroundProperties({
  background,
  update,
  importBackground,
}: {
  background: ProjectState["background"];
  update: (background: ProjectState["background"]) => void;
  importBackground: (file?: File) => void;
}) {
  return (
    <>
      <label className="field"><span>Nombre de capa</span><input value={background.name} onChange={(e) => update({ ...background, name: e.target.value })} /></label>
      <label className="file-button property-file">Importar imagen<input type="file" accept="image/*" hidden onChange={(e) => importBackground(e.target.files?.[0])} /></label>

      <div className="section-label">Transformación</div>
      <div className="field-row">
        <NumberField label="X (%)" ariaLabel="X de fondo" value={background.x} min={-100} max={200} onChange={(x) => update({ ...background, x })} />
        <NumberField label="Y (%)" ariaLabel="Y de fondo" value={background.y} min={-100} max={200} onChange={(y) => update({ ...background, y })} />
      </div>
      <div className="field-row">
        <NumberField label="Escala (×)" ariaLabel="Escala de fondo" value={background.scale} min={0.1} max={10} step={0.05} onChange={(scale) => update({ ...background, scale })} />
        <NumberField label="Ángulo (°)" ariaLabel="Ángulo de fondo" value={background.rotation} min={-360} max={360} onChange={(rotation) => update({ ...background, rotation })} />
      </div>
      <div className="field-row" style={{ margin: "0 8px 14px", display: "flex", gap: "12px" }}>
        <label className="toggle" style={{ margin: 0 }}>
          <input type="checkbox" checked={background.flipX} onChange={(e) => update({ ...background, flipX: e.target.checked })} />
          <span>Voltear horizontal</span>
        </label>
        <label className="toggle" style={{ margin: 0 }}>
          <input type="checkbox" checked={background.flipY} onChange={(e) => update({ ...background, flipY: e.target.checked })} />
          <span>Voltear vertical</span>
        </label>
      </div>

      <div className="section-label">Ajustes de imagen</div>
      <RangeField label="Opacidad" value={background.opacity} min={0} max={1} step={0.05} onChange={(opacity) => update({ ...background, opacity })} />
      <RangeField label="Brillo" value={background.brightness} min={0} max={2} step={0.05} onChange={(brightness) => update({ ...background, brightness })} />
      <RangeField label="Contraste" value={background.contrast} min={0} max={2} step={0.05} onChange={(contrast) => update({ ...background, contrast })} />
      <RangeField label="Saturación" value={background.saturation} min={0} max={2} step={0.05} onChange={(saturation) => update({ ...background, saturation })} />

      <div className="section-label">Trama de fondo</div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={background.texture.enabled}
          onChange={(e) => update({ ...background, texture: { ...background.texture, enabled: e.target.checked } })}
        />
        <span>Activar trama</span>
      </label>
      {background.texture.enabled && (
        <>
          <label className="field">
            <span>Patrón</span>
            <select
              value={background.texture.pattern}
              onChange={(e) => update({ ...background, texture: { ...background.texture, pattern: e.target.value as "grid" | "dots" | "lines" } })}
            >
              <option value="grid">Cuadrícula</option>
              <option value="dots">Puntos</option>
              <option value="lines">Líneas</option>
            </select>
          </label>
          <div className="field-row">
            <NumberField label="Tamaño" value={background.texture.size} min={1} max={100} onChange={(size) => update({ ...background, texture: { ...background.texture, size } })} />
            <NumberField label="Espaciado" value={background.texture.spacing} min={2} max={200} onChange={(spacing) => update({ ...background, texture: { ...background.texture, spacing } })} />
          </div>
          <div className="field-row">
            <RangeField label="Opacidad trama" value={background.texture.opacity} min={0} max={1} step={0.05} onChange={(opacity) => update({ ...background, texture: { ...background.texture, opacity } })} />
            <NumberField label="Ángulo trama (°)" value={background.texture.angle} min={-360} max={360} onChange={(angle) => update({ ...background, texture: { ...background.texture, angle } })} />
          </div>
          <label className="color-field">
            <span>Color de trama</span>
            <input type="color" value={background.texture.color} onChange={(e) => update({ ...background, texture: { ...background.texture, color: e.target.value } })} />
          </label>
        </>
      )}
    </>
  );
}

function VisualizerProperties({ visualizer, update }: { visualizer: VisualizerLayer; update: (patch: Partial<VisualizerLayer>) => void }) {
  const gradient = normalizeGradientStops(visualizer.gradient);
  return <div className="visualizer-properties">
    <label className="field"><span>Nombre de capa</span><input value={visualizer.name} onChange={(e) => update({ name: e.target.value })} /></label>
    <div className="section-label">Transformación</div>
    <div className="field-row">
      <NumberField label="X (%)" ariaLabel="X" value={visualizer.x} min={-100} max={200} onChange={(x) => update({ x })} />
      <NumberField label="Y (%)" ariaLabel="Y" value={visualizer.y} min={-100} max={200} onChange={(y) => update({ y })} />
    </div>
    <div className="field-row">
      <NumberField label="Tamaño (×)" ariaLabel="Tamaño" value={visualizer.scale} min={0.1} max={4} onChange={(scale) => update({ scale })} />
      <NumberField label="Ángulo (°)" ariaLabel="Ángulo" value={visualizer.rotation} min={-360} max={360} onChange={(rotation) => update({ rotation })} />
    </div>
    <NumberField label="Inclinación horizontal (°)" ariaLabel="Inclinación horizontal" value={visualizer.inclination} min={-80} max={80} onChange={(inclination) => update({ inclination })} />
    {visualizer.type === "spectrum" && <><label className="field"><span>Preset</span><select value={visualizer.preset} onChange={(e) => update({ preset: e.target.value as SpectrumPreset })}><option value="bars">Barras sólidas</option><option value="blocks">Bloques</option><option value="points">Puntos</option><option value="dots">Puntos finos</option><option value="lines">Línea</option><option value="area">Área</option><option value="radial">Radial</option></select></label><div className="field-row"><NumberField label="Cantidad" value={visualizer.count} min={4} max={256} onChange={(count) => update({ count })} /><NumberField label="Altura máxima" value={visualizer.maxHeight} min={10} max={400} onChange={(maxHeight) => update({ maxHeight })} /></div><div className="field-row"><NumberField label="Frecuencia mínima (Hz)" value={visualizer.minFrequency} min={0} max={visualizer.maxFrequency} onChange={(minFrequency) => update({ minFrequency })} /><NumberField label="Frecuencia máxima (Hz)" value={visualizer.maxFrequency} min={visualizer.minFrequency} max={24000} onChange={(maxFrequency) => update({ maxFrequency })} /></div><div className="field-row"><RangeField label="Ancho de barra" value={visualizer.barWidth} min={0.05} max={1} step={0.01} onChange={(barWidth) => update({ barWidth })} /><RangeField label="Espaciado de barra" value={visualizer.barSpacing} min={0} max={0.95} step={0.01} onChange={(barSpacing) => update({ barSpacing })} /></div><div className="field-row"><RangeField label="Suavizado de subida" value={visualizer.riseSmoothing} min={0} max={1} step={0.05} onChange={(riseSmoothing) => update({ riseSmoothing })} /><RangeField label="Suavizado de bajada" value={visualizer.fallSmoothing} min={0} max={1} step={0.05} onChange={(fallSmoothing) => update({ fallSmoothing })} /></div><RangeField label="Sensibilidad" value={visualizer.sensitivity} min={0} max={1} step={0.05} onChange={(sensitivity) => update({ sensitivity })} /><label className="checkbox-field"><input type="checkbox" checked={visualizer.mirror} onChange={(e) => update({ mirror: e.target.checked })} /><span>Espejo</span></label>{visualizer.preset === "blocks" && <div className="field-row"><NumberField label="Separación de bloques" value={visualizer.blockGap} min={0} max={20} onChange={(blockGap) => update({ blockGap })} /><NumberField label="Altura de bloques" value={visualizer.blockHeight} min={1} max={40} onChange={(blockHeight) => update({ blockHeight })} /><NumberField label="Redondeo de bloques" value={visualizer.blockRounding} min={0} max={20} onChange={(blockRounding) => update({ blockRounding })} /></div>}</>}
    {visualizer.type === "oscillator" && <><div className="section-label">Oscilador</div><label className="field"><span>Fuente</span><select value={visualizer.source} onChange={(e) => update({ source: e.target.value as "waveform" | "fft" })}><option value="waveform">Forma de onda</option><option value="fft">FFT</option></select></label><RangeField label="Amplitud" value={visualizer.amplitude} min={0} max={2} step={0.05} onChange={(amplitude) => update({ amplitude })} /><NumberField label="Ancho de línea" value={visualizer.lineWidth} min={0.1} max={20} onChange={(lineWidth) => update({ lineWidth })} /><NumberField label="Muestras" value={visualizer.samples} min={2} max={2048} onChange={(samples) => update({ samples })} /></>}
    {visualizer.type === "kaleidoscope" && <><div className="section-label">Kaleidoscopio</div><NumberField label="Segmentos" value={visualizer.segments} min={2} max={128} onChange={(segments) => update({ segments })} /><RangeField label="Radio" value={visualizer.radius} min={0} max={1} step={0.01} onChange={(radius) => update({ radius })} /><NumberField label="Profundidad" value={visualizer.reflectionDepth} min={1} max={8} onChange={(reflectionDepth) => update({ reflectionDepth })} /><RangeField label="Respuesta de audio" value={visualizer.audioResponse} min={0} max={1} step={0.05} onChange={(audioResponse) => update({ audioResponse })} /></>}
    <div className="section-label">Color y estilo</div>
    <div className="color-mode" role="radiogroup" aria-label="Modo de color"><label><input type="radio" name={`color-mode-${visualizer.id}`} aria-label="Sólido" checked={!visualizer.useGradient} onChange={() => update({ useGradient: false })} /> Sólido</label><label><input type="radio" name={`color-mode-${visualizer.id}`} aria-label="Degradado" checked={visualizer.useGradient} onChange={() => update({ useGradient: true })} /> Degradado</label></div>
    {!visualizer.useGradient ? <label className="color-field"><span>Color principal</span><input type="color" value={visualizer.color} onChange={(e) => update({ color: e.target.value })} /></label> : <><GradientEditor stops={gradient} update={(stops) => update({ gradient: stops, color: stops[0].color })} /><NumberField label="Ángulo del degradado (°)" value={visualizer.gradientAngle} min={-360} max={360} onChange={(gradientAngle) => update({ gradientAngle })} /></>}
    <div className="field-row"><RangeField label="Opacidad" value={visualizer.opacity} min={0} max={1} step={0.05} onChange={(opacity) => update({ opacity })} /><NumberField label="Sombra" value={visualizer.shadow} min={0} max={80} onChange={(shadow) => update({ shadow })} /></div><NumberField label="Desenfoque" value={visualizer.blur} min={0} max={40} onChange={(blur) => update({ blur })} />
  </div>;
}

function GradientEditor({ stops, update }: { stops: { color: string }[]; update: (stops: { color: string }[]) => void }) {
  const setStop = (index: number, color: string) => update(stops.map((stop, i) => i === index ? { color } : stop));
  return <div className="gradient-editor"><div className="gradient-title"><span>Paradas del degradado</span><button type="button" onClick={() => update([...stops, { color: stops.at(-1)?.color ?? "#ffffff" }])} aria-label="Añadir parada">＋</button></div>{stops.map((stop, index) => <div className="gradient-stop" key={`${index}-${stop.color}`}><input aria-label={`Color de parada ${index + 1}`} type="color" value={stop.color} onChange={(e) => setStop(index, e.target.value)} /><span>#{index + 1}</span><button type="button" aria-label={`Mover parada ${index + 1} arriba`} disabled={index === 0} onClick={() => update(moveGradientStop(stops, index, -1))}>↑</button><button type="button" aria-label={`Mover parada ${index + 1} abajo`} disabled={index === stops.length - 1} onClick={() => update(moveGradientStop(stops, index, 1))}>↓</button><button type="button" aria-label={`Eliminar parada ${index + 1}`} disabled={stops.length <= 2} onClick={() => update(removeGradientStop(stops, index))}>×</button></div>)}</div>;
}
