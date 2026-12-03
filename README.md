# Visualizer App

Editor de escritorio para crear visualizers de música con espectro reactivo, fondo, textos y exportación para YouTube.

## Desarrollo local

```bash
npm install
npm run dev
```

La interfaz funciona en navegador para iterar rápidamente. La integración Tauri se inicia con:

```bash
npm run tauri dev
```

En Linux, Tauri requiere las bibliotecas de desarrollo GTK/WebKit del sistema. Si `cargo test` falla buscando `glib-2.0`, instala las dependencias de Tauri con permisos de administrador.

## Funcionalidad actual

- Editor oscuro con capas de audio, fondo, visualizadores independientes y textos.
- Capas de visualizador de espectro, oscilador y kaleidoscopio, que pueden coexistir y editarse por separado.
- Espectros de barras sólidas, bloques segmentados, puntos, puntos finos, línea, área y radial.
- El oscilador admite fuente de forma de onda temporal o magnitudes FFT, además de amplitud, ancho de línea y cantidad de muestras.
- El kaleidoscopio usa el fondo después de sus transformaciones y filtros para crear la superficie reflejada; sin fondo, usa una geometría radial reactiva como respaldo.
- Controles de transformación por capa: X, Y, escala, rotación e inclinación horizontal.
- Controles de rango FFT en Hz, sensibilidad/respuesta, altura máxima, suavidad independiente al subir y bajar, cantidad, tamaño, ancho, separación, espejo, redondeo, opacidad y degradado.
- Los degradados son paradas ordenadas, se distribuyen uniformemente según su orden y mantienen un mínimo de dos paradas. En modo sólido sólo se usa el color principal.
- La última capa de visualizador no se puede eliminar; el proyecto siempre conserva al menos una.
- Importación de audio WAV/MP3 e imágenes por selector o drag & drop.
- Proyectos `.vproj` portables como JSON único con recursos embebidos.
- Plantillas sin audio.
- Relaciones 16:9, 4:3 y 1:1; FPS 24, 30 y 60.
- Previsualización, transporte y pantalla completa.

## Estado del MVP

### Hecho

- Shell de escritorio Tauri para Linux x86_64.
- Panel de capas seleccionable con propiedades por capa.
- Renombrado de capas y edición completa de textos (posición, escala, ángulo, espaciado, sombra, desenfoque y reacción dinámica al ritmo del audio).
- Preview reactivo mediante `AnalyserNode` y caché de imágenes.
- Render del oscilador desde waveform o FFT y render del kaleidoscopio sobre el fondo transformado.
- Transformaciones por visualizador y editor de degradados ordenados con mínimo de dos paradas.
- Regla de seguridad que impide eliminar la última capa de visualizador.
- Rango de audio, volumen, seek, control de reproducción, botones de audición (inicio y fin) y fundidos (fade in / out).
- Controles de fondo con transformaciones, volteos X/Y, filtros (brillo, contraste, saturación) y tramas configurables (cuadrícula, puntos, líneas).
- Persistencia de proyectos `.vproj` portable con integración Tauri de contenedor ZIP nativo y compatibilidad con JSON.
- Exportación a MP4 H.264/AAC con FFmpeg con sincronización de rango de audio recortado, selector de destino, progreso en porcentaje y botón de cancelación.
- Presets de espectro con rango FFT completo y geometría sin hueco lateral.
- Bundles `.deb`, `.rpm` y `.AppImage`.

### Pendiente

- Plantillas cargables desde una galería dedicada en la interfaz.
- Curvatura geométrica avanzada en capas de texto.
- Pipeline de renderizado offline determinista fotograma a fotograma en canvas fuera de pantalla.

## Verificación

```bash
npm test -- --run
npm run build
npm run lint
npm run tauri build
```

`npm run tauri build` regenera los bundles `.deb`, `.rpm` y `.AppImage`. La exportación FFmpeg final requiere completar esa integración; el empaquetado Tauri requiere las dependencias nativas Linux descritas arriba.
