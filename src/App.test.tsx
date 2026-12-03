import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "./App";

describe("Visualizer App shell", () => {
  it("shows the Spanish editor workspace", () => {
    render(<App />);
    expect(screen.getByText("Visualizer App")).toBeInTheDocument();
    expect(screen.getByText("Capas")).toBeInTheDocument();
    expect(screen.getByText(/Previsualización/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exportar video" })).toBeInTheDocument();
  });

  it("switches the properties panel when a non-text layer is selected", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByText("Imagen de fondo", { selector: "button" }));

    expect(screen.getByText("Imagen de fondo", { selector: ".muted" })).toBeInTheDocument();
    expect(screen.getByText("Importar imagen", { selector: "label.property-file" })).toBeInTheDocument();
  });

  it("adds independent oscillator and kaleidoscope visualizer layers", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Añadir visualizador" }));
    await user.click(screen.getByRole("menuitem", { name: "Oscilador" }));
    await user.click(screen.getByRole("button", { name: "Añadir visualizador" }));
    await user.click(screen.getByRole("menuitem", { name: "Kaleidoscopio" }));

    expect(screen.getByRole("button", { name: /Oscilador/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Kaleidoscopio/ })).toBeInTheDocument();
  });

  it("selects one visualizer layer and updates only that layer", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Añadir visualizador" }));
    await user.click(screen.getByRole("menuitem", { name: "Oscilador" }));
    await user.click(screen.getByRole("button", { name: /Oscilador/ }));

    expect(screen.getByText("Oscilador", { selector: ".muted" })).toBeInTheDocument();
    const x = screen.getByLabelText("X");
    await user.clear(x);
    await user.type(x, "25");
    expect(x).toHaveValue(25);

    await user.click(screen.getByRole("button", { name: /Espectro/ }));
    expect(screen.getByText("Espectro", { selector: ".muted" })).toBeInTheDocument();
    expect(screen.getByLabelText("X")).toHaveValue(50);
  });

  it("shows visualizer transform controls with units and type-specific controls", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Espectro/ }));

    expect(screen.getByText("X (%)")).toBeInTheDocument();
    expect(screen.getByText("Y (%)")).toBeInTheDocument();
    expect(screen.getByText("Tamaño (×)")).toBeInTheDocument();
    expect(screen.getByText("Ángulo (°)")).toBeInTheDocument();
    expect(screen.getByText("Inclinación horizontal (°)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Añadir visualizador" }));
    await user.click(screen.getByRole("menuitem", { name: "Oscilador" }));
    await user.click(screen.getByRole("button", { name: /Oscilador/ }));
    expect(screen.getByText("Fuente")).toBeInTheDocument();
    expect(screen.getByText("Amplitud")).toBeInTheDocument();
    expect(screen.getByText("Ancho de línea")).toBeInTheDocument();
    expect(screen.getByText("Muestras")).toBeInTheDocument();
  });

  it("shows the complete spectrum control set in the spectrum properties panel", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Espectro/ }));

    for (const label of ["Frecuencia mínima (Hz)", "Frecuencia máxima (Hz)", "Suavizado de subida", "Suavizado de bajada", "Ancho de barra", "Espaciado de barra", "Espejo", "Sombra", "Desenfoque", "Ángulo del degradado (°)"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    await user.selectOptions(screen.getByDisplayValue("Barras sólidas"), "blocks");
    expect(screen.getByText("Separación de bloques")).toBeInTheDocument();
    expect(screen.getByText("Altura de bloques")).toBeInTheDocument();
    expect(screen.getByText("Redondeo de bloques")).toBeInTheDocument();
  });

  it("edits solid and ordered gradient stops while keeping two stops", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Espectro/ }));

    await user.click(screen.getByRole("radio", { name: "Sólido" }));
    expect(screen.getByText("Color principal")).toBeInTheDocument();
    expect(screen.queryByText("Paradas del degradado")).not.toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Degradado" }));
    expect(screen.getByText("Paradas del degradado")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Añadir parada" }));
    expect(screen.getAllByLabelText(/Color de parada/)).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Mover parada 2 arriba" }));
    await user.click(screen.getByRole("button", { name: "Eliminar parada 1" }));
    await user.click(screen.getByRole("button", { name: "Eliminar parada 1" }));
    expect(screen.getAllByLabelText(/Color de parada/)).toHaveLength(2);
  });

  it("loads a visualizers-first project without a spectrum mirror", async () => {
    const user = userEvent.setup();
    render(<App />);
    const project = {
      version: 1,
      name: "Visualizers only",
      visualizers: [{
        id: "loaded-oscillator",
        type: "oscillator",
        name: "Cargado",
        x: 25,
        y: 50,
        scale: 1,
        rotation: 0,
        inclination: 0,
        sensitivity: 0.7,
        maxHeight: 180,
        responseSpeed: 0.7,
        opacity: 1,
        color: "#7dd3fc",
        gradient: [{ color: "#7dd3fc" }, { color: "#c084fc" }],
        useGradient: true,
        shadow: 12,
        blur: 0,
        source: "waveform",
        amplitude: 1,
        lineWidth: 2,
        samples: 256,
      }],
      audio: { type: "audio", name: "Audio", fileName: null, dataUrl: null, duration: 0, start: 0, end: 0, volume: 1, fadeIn: 0, fadeOut: 0 },
      background: { type: "background", name: "Fondo", fileName: null, dataUrl: null, x: 50, y: 50, scale: 1, rotation: 0, flipX: false, flipY: false, opacity: 1, brightness: 1, contrast: 1, saturation: 1, texture: { enabled: false, pattern: "grid", size: 12, spacing: 24, opacity: 0.25, color: "#ffffff", angle: 0 } },
      texts: [],
    };
    const file = new File([JSON.stringify(project)], "visualizers-only.vproj", { type: "application/json" });

    await user.upload(screen.getByLabelText("Abrir proyecto"), file);

    await waitFor(() => expect(screen.getByRole("button", { name: /Cargado/ })).toBeInTheDocument());
    expect(screen.getByText("Cargado", { selector: ".muted" })).toBeInTheDocument();
  });

  it.each([
    ["rejects malformed audio", { audio: null }],
    ["rejects malformed background", { background: "not-an-object" }],
    ["rejects missing visualizers", { visualizers: undefined }],
    ["rejects empty visualizers", { visualizers: [] }],
    ["rejects null visualizer entries", { visualizers: [null] }],
    ["rejects non-object visualizer entries", { visualizers: ["oscillator"] }],
    ["rejects unsupported visualizer types", { visualizers: [{ type: "unknown" }] }],
    ["rejects visualizers missing identity fields", { visualizers: [{ type: "oscillator", id: "", name: "" }] }],
  ])("%s", async (_label, patch) => {
    const user = userEvent.setup();
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    render(<App />);
    const project = {
      version: 1,
      audio: { type: "audio", name: "Audio" },
      background: { type: "background", name: "Fondo" },
      visualizers: [{ type: "oscillator", id: "valid-id", name: "Valid" }],
      ...patch,
    };
    const file = new File([JSON.stringify(project)], "invalid.vproj", { type: "application/json" });

    await user.upload(screen.getByLabelText("Abrir proyecto"), file);

    await waitFor(() => expect(alert).toHaveBeenCalledWith("No se pudo abrir el proyecto. El archivo no tiene un formato .vproj compatible."));
    alert.mockRestore();
  });

  it("shows complete background controls including transforms, flips, filters, and texture options", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByText("Imagen de fondo", { selector: "button" }));
    expect(screen.getByText("X (%)")).toBeInTheDocument();
    expect(screen.getByText("Y (%)")).toBeInTheDocument();
    expect(screen.getByText("Escala (×)")).toBeInTheDocument();
    expect(screen.getByText("Ángulo (°)")).toBeInTheDocument();
    expect(screen.getByText("Voltear horizontal")).toBeInTheDocument();
    expect(screen.getByText("Voltear vertical")).toBeInTheDocument();
    expect(screen.getByText("Brillo")).toBeInTheDocument();
    expect(screen.getByText("Contraste")).toBeInTheDocument();
    expect(screen.getByText("Saturación")).toBeInTheDocument();
    expect(screen.getByText("Activar trama")).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Activar trama" }));
    expect(screen.getByText("Patrón")).toBeInTheDocument();
    expect(screen.getByText("Color de trama")).toBeInTheDocument();
  });

  it("shows complete text controls including transforms, style, and audio reactivity", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Añadir texto" }));
    await user.click(screen.getByText("Texto", { selector: "button" }));

    expect(screen.getByText("Contenido")).toBeInTheDocument();
    expect(screen.getByText("Fuente")).toBeInTheDocument();
    expect(screen.getByText("X (%)")).toBeInTheDocument();
    expect(screen.getByText("Y (%)")).toBeInTheDocument();
    expect(screen.getByText("Escala (×)")).toBeInTheDocument();
    expect(screen.getByText("Ángulo (°)")).toBeInTheDocument();
    expect(screen.getByText("Espaciado (px)")).toBeInTheDocument();
    expect(screen.getByText("Sombra")).toBeInTheDocument();
    expect(screen.getByText("Desenfoque")).toBeInTheDocument();
    expect(screen.getByText("Reaccionar al ritmo del audio")).toBeInTheDocument();
  });

  it("shows audio audition buttons and fade controls", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByText("Audio", { selector: "button" }));
    expect(screen.getByRole("button", { name: /Escuchar inicio/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Escuchar fin/ })).toBeInTheDocument();
    expect(screen.getByText("Fundido entrada (s)")).toBeInTheDocument();
    expect(screen.getByText("Fundido salida (s)")).toBeInTheDocument();
  });
});
