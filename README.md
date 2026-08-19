# Retro MP3 Player

A skeuomorphic, retro desktop audio player inspired by classic late-90s / early-2000s MP3 software (Winamp 2.x), featuring a custom Web Audio DSP pipeline, real-time visualizers, dockable modular windows, and full desktop integrations.

---

## Project Background

This project was born out of pure nostalgia. Seeing classic MP3 players from the late 90s and early 2000s—with their iconic brushed-metal skeuomorphic interfaces, pixelated green LCD displays, glowing VFD spectrum visualizers, and magnetic snapping windows—brought back memories of the golden era of desktop music playback. 

Driven by that nostalgia, this application was created to faithfully recreate the look, feel, and tactile feedback of those classic players while powering it with modern desktop and Web Audio technologies.

---

## System Architecture

The application is built on an **Electron architecture** combining Node.js native desktop capabilities with high-performance HTML5/Canvas rendering and the Web Audio API for digital signal processing (DSP).

```
┌─────────────────────────────────────────────────────────────┐
│                    Electron Main Process                    │
│  - Frameless Window Management                              │
│  - Native File Dialogs & File System I/O                    │
│  - Global Media Keys & System Tray Integration              │
└──────────────────────────────┬──────────────────────────────┘
                               │ IPC Bridge (Context Isolation)
┌──────────────────────────────▼──────────────────────────────┐
│                  Renderer Process (UI / Core)               │
│                                                             │
│  ┌────────────────────────┐    ┌─────────────────────────┐  │
│  │   UI & Window Manager  │    │     Playlist Manager    │  │
│  │ - Skeuomorphic Windows │    │ - Multi-format Loading  │  │
│  │ - Edge Snapping/Docking│    │ - M3U Import / Export   │  │
│  │ - Shade Mode & Controls│    │ - Shuffle, Repeat, Queue│  │
│  └───────────┬────────────┘    └────────────┬────────────┘  │
│              │                              │               │
│  ┌───────────▼──────────────────────────────▼────────────┐  │
│  │                  Audio Engine (DSP)                   │  │
│  │  Audio Source / Procedural Synthesizer                │  │
│  │   └─► Preamp Gain (-12 dB to +12 dB)                  │  │
│  │        └─► 10-Band Peaking Graphic EQ Filters         │  │
│  │             └─► Stereo Panner                         │  │
│  │                  └─► Master Gain                      │  │
│  │                       ├─► AnalyserNode (FFT / Wave)   │  │
│  │                       └─► AudioContext Destination    │  │
│  └───────────────────────────┬───────────────────────────┘  │
│                              │                              │
│  ┌───────────────────────────▼───────────────────────────┐  │
│  │                 Canvas Rendering Engines              │  │
│  │  - 16-Band VFD Spectrum Analyzer & Peak Cap Physics   │  │
│  │  - Real-time Oscilloscope Waveform Renderer           │  │
│  │  - 10-Band Cubic Spline EQ Frequency Response Curve   │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

### What It Does & How It Does It

#### 1. Audio Engine & DSP Pipeline (`src/audioEngine.js`)
- **What it does:** Plays audio files with precision volume, stereo panning, preamplification, 10-band equalization, and procedural retro synth audio generation.
- **How it does it:**
  - Uses `AudioContext` to construct a multi-stage modular DSP graph:
    $$\text{Source} \rightarrow \text{Preamp Gain} \rightarrow \text{10x BiquadFilterNodes} \rightarrow \text{StereoPanner} \rightarrow \text{MasterGain} \rightarrow \text{AnalyserNode} \rightarrow \text{Destination}$$
  - **10-Band Graphic Equalizer:** Configures 10 `BiquadFilterNode` peaking filters centered at standard octave intervals (70 Hz, 180 Hz, 320 Hz, 600 Hz, 1 kHz, 3 kHz, 6 kHz, 12 kHz, 14 kHz, 16 kHz) with a tuned $Q = 1.4$.
  - **Procedural Synthesizer:** Includes built-in algorithmic chiptune and retro synth voice generation using procedural audio buffers.

#### 2. Real-Time Visualizers (`src/spectrumRenderer.js`, `src/eqRenderer.js`)
- **What it does:** Renders a 16-band vacuum fluorescent display (VFD) spectrum analyzer, real-time oscilloscope waveform, and dynamic EQ frequency response curve.
- **How it does it:**
  - **Spectrum Analyzer:** Pulls frequency data using `AnalyserNode.getByteFrequencyData()`, groups frequencies into 16 logarithmically spaced bands, renders retro segmented LED bars with phosphor color gradients (green to amber to red), and simulates gravity physics for floating peak caps.
  - **Oscilloscope:** Pulls time-domain data via `AnalyserNode.getByteTimeDomainData()` and renders smooth waveform lines with decay trails across frames.
  - **EQ Curve:** Uses **cubic spline interpolation** across the 10 EQ band gains to plot a continuous, smooth frequency response curve on the equalizer display.

#### 3. Modular Skeuomorphic Window Management (`src/windowManager.js`)
- **What it does:** Provides independent, draggable, and dockable panels (Main Player, Equalizer, Playlist Editor) with authentic skeuomorphic styling.
- **How it does it:**
  - Tracks absolute positions and bounding boxes for all modular windows.
  - Implements **magnetic snapping physics** that automatically snap windows together when dragged within edge proximity.
  - Supports **Shade Mode**, collapsing windows into compact titlebar strips while maintaining active playback controls.

#### 4. Playlist & File Handling (`src/playlist.js`, `src/electronBridge.js`)
- **What it does:** Manages track queues, drag-and-drop file ingestion, playback modes (shuffle, repeat, playlist loop), and M3U playlist import/export.
- **How it does it:**
  - Decodes audio files (MP3, WAV, OGG, FLAC, AAC, M4A, WMA) asynchronously using `AudioContext.decodeAudioData()`.
  - Supports drag-and-drop events directly onto the player window, parsing individual tracks as well as structured M3U playlists.

#### 5. Native Desktop Integration (`main.js`, `preload.js`)
- **What it does:** Provides seamless Windows OS integration including system tray controls, global media key shortcuts, and frameless window handling.
- **How it does it:**
  - Communicates securely across processes via Electron's `contextBridge` and `ipcRenderer` / `ipcMain` channels.
  - Registers global system shortcuts (`MediaPlayPause`, `MediaNextTrack`, `MediaPreviousTrack`, `MediaStop`) to control playback even when minimized.
  - Generates a custom pixel-art lightning bolt icon for the Windows system tray with quick-access context menus.

---

## How to Run

Check the **[Releases](https://github.com/AakarshanManiGiri/Retro-MP3/releases)** section the **portable version is available** for direct download and can be run immediately without any installation.
