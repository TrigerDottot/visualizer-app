<div align="center">
  <img src="src/assets/hero.png" alt="Visualizer App" width="120" />

  <h1>Visualizer App</h1>
  <p><strong>Turn sound into something you can see.</strong></p>
  <p>A desktop music-visualizer studio for building layered, audio-reactive scenes and exporting them as MP4.</p>

  <p>
    <img alt="Linux x86_64" src="https://img.shields.io/badge/platform-Linux%20x86__64-8b5cf6?style=for-the-badge&logo=linux&logoColor=white" />
    <img alt="Tauri 2" src="https://img.shields.io/badge/desktop-Tauri%202-24c8db?style=for-the-badge&logo=tauri&logoColor=white" />
    <img alt="React" src="https://img.shields.io/badge/UI-React%2019-149eca?style=for-the-badge&logo=react&logoColor=white" />
    <img alt="TypeScript" src="https://img.shields.io/badge/code-TypeScript-3178c6?style=for-the-badge&logo=typescript&logoColor=white" />
  </p>
</div>

---

## 🎚️ Make the music visible

Build a visualizer your way: import a track, shape the scene with independent layers, and watch the composition react in real time. From clean spectrum bars to kaleidoscopic motion, the editor keeps the controls close and the canvas front and center.

### ✨ In the studio

| 🎛️ Layered visuals | 🎵 Audio-reactive |
|:--|:--|
| Combine spectrum, oscillator, kaleidoscope, background, and text layers. Edit each visualizer independently. | Choose waveform or FFT oscillators, tune frequency ranges in Hz, and shape rise/fall response and maximum height. |
| 🌈 **Style every layer** | 🖼️ **Build the scene** |
| Order multiple gradient colors, adjust transforms, and tailor spectrum presets from bars and blocks to dots, lines, area, and radial. | Position, rotate, scale, and filter the background; add editable text and preview in 16:9, 4:3, or 1:1. |

### 📦 Export your mix

Record the live canvas preview and let **FFmpeg** encode an **H.264/AAC MP4**. The desktop app offers a destination picker, shows export progress, supports cancellation, and uses the selected audio range and fades. By default, exports go to your `Downloads` folder.

> **Export note:** recording follows the preview canvas dimensions and runs in real time. A deterministic, offline full-resolution render is not implemented yet.

## 🚀 Get started

### Run the desktop app

Install Node.js, Rust, the Linux prerequisites for [Tauri 2](https://v2.tauri.app/start/prerequisites/), and FFmpeg. Then:

```bash
git clone https://github.com/TrigerDottot/visualizer-app.git
cd visualizer-app
npm install
npm run tauri dev
```

Check that FFmpeg is available:

```bash
ffmpeg -version
```

For quick UI work in a browser, run `npm run dev`. Native project dialogs and FFmpeg export are available in the Tauri desktop app.

### Build Linux packages

```bash
npm run tauri build
```

The generated `.deb`, `.rpm`, and `.AppImage` bundles are placed under:

```text
src-tauri/target/release/bundle/
```

## 🧰 Built with

**React · TypeScript · Vite · Tauri 2 · Rust · Canvas 2D · FFmpeg**

The frontend owns the editor and real-time canvas composition. The Rust/Tauri backend handles native project files, destination dialogs, and FFmpeg export.

## 🗺️ What's next

- Offline, frame-by-frame rendering for full-resolution exports.
- A browsable gallery of reusable project templates.
- Curved text layouts and more advanced typography controls.
- Broader platform support.

## 🧪 Development checks

```bash
npm test -- --run
npm run build
npm run lint
cargo test --manifest-path src-tauri/Cargo.toml
```

---

<div align="center">
  <sub>Made for music that deserves more than a static image. 🎶</sub>
</div>
