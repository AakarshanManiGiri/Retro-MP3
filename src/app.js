/**
 * Winamp 2.91 - Main UI Controller & Interactive Event Orchestrator
 * 
 * Coordinates:
 * - AudioEngine (DSP Pipeline & Procedural Synthesizer)
 * - SpectrumRenderer (16-Band VFD Spectrum & Oscilloscope)
 * - EqRenderer (10-Band Cubic Spline Response Curve)
 * - Playlist (Track Manager, Navigation, Drag-and-Drop)
 */

import { audioEngine } from './audioEngine.js';
import { spectrumRenderer } from './spectrumRenderer.js';
import { eqRenderer } from './eqRenderer.js';
import { playlist } from './playlist.js';
import { electronBridge } from './electronBridge.js';
import { windowManager } from './windowManager.js';

// =============================================================================
// EQ PRESETS DEFINITIONS (Standard 10-Band Gains in dB: 70Hz - 16kHz)
// =============================================================================
export const EQ_PRESETS = {
    'flat': {
        preamp: 0,
        gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    },
    'rock': {
        preamp: 0,
        gains: [4.5, 3.0, 1.5, 0, -1.0, -0.5, 1.5, 3.0, 4.0, 4.5]
    },
    'techno': {
        preamp: 0,
        gains: [5.0, 4.0, 2.0, 0, -2.0, 0, 2.0, 4.0, 4.5, 4.5]
    },
    'pop': {
        preamp: 0,
        gains: [-1.5, 1.0, 3.5, 4.0, 3.0, 0, -1.0, -1.0, 1.5, 2.0]
    },
    'club': {
        preamp: 0,
        gains: [0, 0, 2.0, 3.5, 3.5, 3.5, 2.0, 0, 0, 0]
    },
    'full-bass': {
        preamp: 0,
        gains: [6.0, 5.5, 5.0, 3.0, 1.0, 0, -1.5, -3.0, -4.5, -5.0]
    },
    'soft': {
        preamp: 0,
        gains: [3.0, 1.5, 0, -1.5, -1.0, 1.5, 3.0, 4.0, 5.0, 5.5]
    },
    'classical': {
        preamp: 0,
        gains: [4.5, 3.5, 3.0, 2.5, -1.5, -1.5, 0, 2.0, 3.0, 3.5]
    },
    'treble-boost': {
        preamp: 0,
        gains: [-4.0, -3.0, -2.0, 0, 1.5, 3.0, 4.5, 6.0, 6.0, 6.0]
    }
};

export class WinampApp {
    constructor() {
        this.audioEngine = audioEngine;
        this.spectrumRenderer = spectrumRenderer;
        this.eqRenderer = eqRenderer;
        this.playlist = playlist;
        this.windowManager = windowManager;

        // UI State
        this.timeDisplayMode = 'elapsed'; // 'elapsed' | 'remaining'
        this.isUserSeeking = false;
        this.isEqAuto = false;
        this.isShadeMode = false;

        // Cached DOM Elements
        this.dom = {};
    }

    /**
     * Bootstrap Winamp Application
     */
    init() {
        this.cacheDomElements();
        this.initModules();
        this.bindEvents();
        this.syncInitialState();
        this.startClockLoop();
        this.windowManager.init();
        electronBridge.init(this);
        console.log('⚡ Winamp 2.91 UI Controller Initialized successfully.');
    }

    /**
     * Cache all interactive DOM elements
     */
    cacheDomElements() {
        this.dom = {
            // Windows
            appContainer: document.getElementById('winamp-app'),
            mainWindow: document.getElementById('main-window'),
            eqWindow: document.getElementById('equalizer-window'),
            plWindow: document.getElementById('playlist-window'),
            plContainer: document.getElementById('playlist-container'),

            // Titlebar window buttons
            btnMainMin: document.getElementById('btn-main-min'),
            btnMainMode: document.getElementById('btn-main-mode'),
            btnMainClose: document.getElementById('btn-main-close'),
            btnEqClose: document.getElementById('btn-eq-close'),
            btnPlClose: document.getElementById('btn-pl-close'),

            // Display & Indicators
            mainLcd: document.getElementById('main-lcd'),
            digitalClock: document.getElementById('digital-clock'),
            timerMinus: document.getElementById('timer-minus-sign'),
            timerContainer: document.querySelector('.timer-container'),
            ledPlay: document.getElementById('led-play-indicator'),
            ledPause: document.getElementById('led-pause-indicator'),
            canvasSpectrum: document.getElementById('canvas-spectrum'),
            marqueeText: document.getElementById('marquee-text'),
            trackMarquee: document.getElementById('track-marquee'),
            specKbps: document.getElementById('spec-kbps'),
            specKhz: document.getElementById('spec-khz'),
            modeMono: document.getElementById('mode-mono'),
            modeStereo: document.getElementById('mode-stereo'),
            ledAudioActive: document.getElementById('led-audio-active'),

            // Clutter Bar / Window Toggles
            btnEqToggle: document.getElementById('btn-eq-toggle'),
            btnPlToggle: document.getElementById('btn-pl-toggle'),

            // Sliders
            sliderVolume: document.getElementById('slider-volume'),
            sliderBalance: document.getElementById('slider-balance'),
            sliderSeek: document.getElementById('slider-seek'),
            sliderPreamp: document.getElementById('slider-preamp'),
            bandSliders: Array.from(document.querySelectorAll('.eq-band-slider')),

            // Main Transport Buttons
            btnPrev: document.getElementById('btn-prev'),
            btnPlay: document.getElementById('btn-play'),
            btnPause: document.getElementById('btn-pause'),
            btnStop: document.getElementById('btn-stop'),
            btnNext: document.getElementById('btn-next'),
            btnOpen: document.getElementById('btn-open'),

            // Modes (Shuffle, Repeat)
            btnShuffle: document.getElementById('btn-shuffle'),
            ledShuffle: document.getElementById('led-shuffle'),
            btnRepeat: document.getElementById('btn-repeat'),
            ledRepeat: document.getElementById('led-repeat'),

            // Equalizer Controls
            btnEqOn: document.getElementById('btn-eq-on'),
            ledEqOn: document.getElementById('led-eq-on'),
            btnEqAuto: document.getElementById('btn-eq-auto'),
            ledEqAuto: document.getElementById('led-eq-auto'),
            canvasEqCurve: document.getElementById('canvas-eq-curve'),
            selectPresets: document.getElementById('select-presets'),

            // Playlist Controls
            playlistTable: document.getElementById('playlist-table'),
            plTrackTime: document.getElementById('pl-track-time'),
            plTotalTime: document.getElementById('pl-total-time'),
            btnPlAdd: document.getElementById('btn-pl-add'),
            btnPlRem: document.getElementById('btn-pl-rem'),
            btnPlSel: document.getElementById('btn-pl-sel'),
            btnPlMisc: document.getElementById('btn-pl-misc'),
            btnPlListOpts: document.getElementById('btn-pl-list-opts'),

            // Mini Playlist Transport
            btnPlPrev: document.getElementById('btn-pl-prev'),
            btnPlPlay: document.getElementById('btn-pl-play'),
            btnPlPause: document.getElementById('btn-pl-pause'),
            btnPlStop: document.getElementById('btn-pl-stop'),
            btnPlNext: document.getElementById('btn-pl-next'),
            btnPlEject: document.getElementById('btn-pl-eject'),

            // Hidden file input
            fileInput: document.getElementById('file-input')
        };
    }

    /**
     * Initialize submodules with DOM elements
     */
    initModules() {
        // 1. Initialize Playlist manager
        this.playlist.init(
            this.dom.playlistTable,
            this.dom.plTotalTime,
            this.dom.plTrackTime
        );

        // 2. Initialize Spectrum Visualizer Canvas
        if (this.dom.canvasSpectrum) {
            this.spectrumRenderer.init(this.dom.canvasSpectrum, this.audioEngine);
        }

        // 3. Initialize EQ Response Curve Canvas
        if (this.dom.canvasEqCurve) {
            this.eqRenderer.init(this.dom.canvasEqCurve);
            this.updateEqDisplay();
        }
    }

    /**
     * Synchronize initial state between audio engine, playlist, and UI
     */
    syncInitialState() {
        // Set initial volume
        if (this.dom.sliderVolume) {
            const vol = parseFloat(this.dom.sliderVolume.value) / 100;
            this.audioEngine.setVolume(vol);
        }

        // Set initial balance
        if (this.dom.sliderBalance) {
            const bal = parseFloat(this.dom.sliderBalance.value) / 100;
            this.audioEngine.setBalance(bal);
        }

        // Set initial preamp & EQ
        if (this.dom.sliderPreamp) {
            this.audioEngine.setPreamp(parseFloat(this.dom.sliderPreamp.value));
        }

        this.dom.bandSliders.forEach(slider => {
            const band = parseInt(slider.dataset.band, 10);
            const gain = parseFloat(slider.value);
            this.audioEngine.setEqGain(band, gain);
        });

        // Sync track info with active track (Track 4: Crusher-P - Echo)
        const activeTrack = this.playlist.getActiveTrack();
        const activeIndex = this.playlist.getActiveIndex();
        this.updateTrackInfoDisplay(activeTrack, activeIndex);
    }

    /**
     * Register all interactive UI events & keyboard bindings
     */
    bindEvents() {
        // =====================================================================
        // 1. Main & Mini Transport Buttons
        // =====================================================================
        const handlePlay = () => this.handlePlay();
        const handlePause = () => this.handlePause();
        const handleStop = () => this.handleStop();
        const handlePrev = () => this.handlePrev();
        const handleNext = () => this.handleNext();
        const handleOpen = () => this.handleOpen();

        if (this.dom.btnPlay) this.dom.btnPlay.addEventListener('click', handlePlay);
        if (this.dom.btnPlPlay) this.dom.btnPlPlay.addEventListener('click', handlePlay);

        if (this.dom.btnPause) this.dom.btnPause.addEventListener('click', handlePause);
        if (this.dom.btnPlPause) this.dom.btnPlPause.addEventListener('click', handlePause);

        if (this.dom.btnStop) this.dom.btnStop.addEventListener('click', handleStop);
        if (this.dom.btnPlStop) this.dom.btnPlStop.addEventListener('click', handleStop);

        if (this.dom.btnPrev) this.dom.btnPrev.addEventListener('click', handlePrev);
        if (this.dom.btnPlPrev) this.dom.btnPlPrev.addEventListener('click', handlePrev);

        if (this.dom.btnNext) this.dom.btnNext.addEventListener('click', handleNext);
        if (this.dom.btnPlNext) this.dom.btnPlNext.addEventListener('click', handleNext);

        if (this.dom.btnOpen) this.dom.btnOpen.addEventListener('click', handleOpen);
        if (this.dom.btnPlEject) this.dom.btnPlEject.addEventListener('click', handleOpen);
        if (this.dom.btnPlAdd) this.dom.btnPlAdd.addEventListener('click', handleOpen);

        // =====================================================================
        // 2. Window Toggles & Close Controls
        // =====================================================================
        if (this.dom.btnEqToggle) {
            this.dom.btnEqToggle.addEventListener('click', () => this.toggleWindow('eq'));
        }
        if (this.dom.btnPlToggle) {
            this.dom.btnPlToggle.addEventListener('click', () => this.toggleWindow('pl'));
        }
        if (this.dom.btnEqClose) {
            this.dom.btnEqClose.addEventListener('click', () => this.closeWindow('eq'));
        }
        if (this.dom.btnPlClose) {
            this.dom.btnPlClose.addEventListener('click', () => this.closeWindow('pl'));
        }
        if (this.dom.btnMainClose) {
            this.dom.btnMainClose.addEventListener('click', () => this.handleStop());
        }
        if (this.dom.btnMainMode) {
            this.dom.btnMainMode.addEventListener('click', () => this.toggleShadeMode());
        }

        // =====================================================================
        // 3. Playback Modes (Shuffle, Repeat)
        // =====================================================================
        if (this.dom.btnShuffle) {
            this.dom.btnShuffle.addEventListener('click', () => {
                const active = this.playlist.toggleShuffle();
                this.dom.btnShuffle.classList.toggle('active', active);
                this.dom.btnShuffle.setAttribute('aria-pressed', active.toString());
            });
        }

        if (this.dom.btnRepeat) {
            this.dom.btnRepeat.addEventListener('click', () => {
                const active = this.playlist.toggleRepeat();
                this.dom.btnRepeat.classList.toggle('active', active);
                this.dom.btnRepeat.setAttribute('aria-pressed', active.toString());
            });
        }

        // =====================================================================
        // 4. Sliders (Volume, Balance, Seek)
        // =====================================================================
        if (this.dom.sliderVolume) {
            this.dom.sliderVolume.addEventListener('input', (e) => {
                const vol = parseFloat(e.target.value) / 100;
                this.audioEngine.setVolume(vol);
            });
        }

        if (this.dom.sliderBalance) {
            this.dom.sliderBalance.addEventListener('input', (e) => {
                const bal = parseFloat(e.target.value) / 100;
                this.audioEngine.setBalance(bal);
            });
        }

        if (this.dom.sliderSeek) {
            this.dom.sliderSeek.addEventListener('mousedown', () => {
                this.isUserSeeking = true;
            });
            this.dom.sliderSeek.addEventListener('touchstart', () => {
                this.isUserSeeking = true;
            }, { passive: true });

            this.dom.sliderSeek.addEventListener('input', (e) => {
                const pct = parseFloat(e.target.value) / 100;
                const duration = this.audioEngine.getDuration() || (this.playlist.getActiveTrack()?.duration || 0);
                const targetTime = duration * pct;
                this.updateClockDisplay(targetTime, duration);
            });

            const finishSeek = (e) => {
                if (this.isUserSeeking) {
                    this.isUserSeeking = false;
                    const pct = parseFloat(e.target.value) / 100;
                    const duration = this.audioEngine.getDuration() || (this.playlist.getActiveTrack()?.duration || 0);
                    const targetTime = duration * pct;
                    this.audioEngine.seekTo(targetTime);
                }
            };

            this.dom.sliderSeek.addEventListener('change', finishSeek);
            this.dom.sliderSeek.addEventListener('mouseup', finishSeek);
            this.dom.sliderSeek.addEventListener('touchend', finishSeek);
        }

        // =====================================================================
        // 5. Equalizer Sliders, Toggles & Presets
        // =====================================================================
        if (this.dom.sliderPreamp) {
            this.dom.sliderPreamp.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                this.audioEngine.setPreamp(val);
                this.updateEqDisplay();
            });
        }

        this.dom.bandSliders.forEach(slider => {
            slider.addEventListener('input', (e) => {
                const band = parseInt(e.target.dataset.band, 10);
                const gain = parseFloat(e.target.value);
                this.audioEngine.setEqGain(band, gain);
                this.updateEqDisplay();
            });
        });

        if (this.dom.btnEqOn) {
            this.dom.btnEqOn.addEventListener('click', () => {
                const isEnabled = !this.audioEngine.eqEnabled;
                this.audioEngine.setEqEnabled(isEnabled);
                this.dom.btnEqOn.classList.toggle('active', isEnabled);
                if (this.dom.ledEqOn) this.dom.ledEqOn.classList.toggle('active', isEnabled);
                this.dom.btnEqOn.setAttribute('aria-pressed', isEnabled.toString());
                this.updateEqDisplay();
            });
        }

        if (this.dom.btnEqAuto) {
            this.dom.btnEqAuto.addEventListener('click', () => {
                this.isEqAuto = !this.isEqAuto;
                this.dom.btnEqAuto.classList.toggle('active', this.isEqAuto);
                if (this.dom.ledEqAuto) this.dom.ledEqAuto.classList.toggle('active', this.isEqAuto);
                this.dom.btnEqAuto.setAttribute('aria-pressed', this.isEqAuto.toString());
            });
        }

        if (this.dom.selectPresets) {
            this.dom.selectPresets.addEventListener('change', (e) => {
                this.applyPreset(e.target.value);
            });
        }

        // =====================================================================
        // 6. Playlist Actions & Options
        // =====================================================================
        if (this.dom.btnPlRem) {
            this.dom.btnPlRem.addEventListener('click', () => {
                const removed = this.playlist.removeTrack();
                if (removed && this.audioEngine.isPlaying()) {
                    this.playCurrentTrack();
                }
            });
        }

        if (this.dom.btnPlSel) {
            this.dom.btnPlSel.addEventListener('click', () => {
                // Select all / Invert indicator feedback
                const count = this.playlist.getTrackCount();
                if (count > 0) {
                    const nextIdx = (this.playlist.getActiveIndex() + 1) % count;
                    this.playlist.selectTrack(nextIdx, true);
                }
            });
        }

        if (this.dom.btnPlMisc || this.dom.btnPlListOpts) {
            const handlePlOpts = () => {
                const choice = confirm('Playlist Options:\n\nClick [OK] to reset playlist to 7 default tracks.\nClick [Cancel] to clear all tracks.');
                if (choice) {
                    this.playlist.resetToDefaults();
                    this.handleStop();
                } else {
                    this.playlist.clear();
                    this.handleStop();
                }
            };
            if (this.dom.btnPlMisc) this.dom.btnPlMisc.addEventListener('click', handlePlOpts);
            if (this.dom.btnPlListOpts) this.dom.btnPlListOpts.addEventListener('click', handlePlOpts);
        }

        // Toggle Elapsed / Remaining Time Display Mode
        if (this.dom.timerContainer) {
            this.dom.timerContainer.addEventListener('click', () => {
                this.timeDisplayMode = this.timeDisplayMode === 'elapsed' ? 'remaining' : 'elapsed';
                this.updateClockDisplay(this.audioEngine.getCurrentTime(), this.audioEngine.getDuration());
            });
        }

        // =====================================================================
        // 7. File Input & Drag & Drop Support
        // =====================================================================
        if (this.dom.fileInput) {
            this.dom.fileInput.addEventListener('change', (e) => {
                if (e.target.files && e.target.files.length > 0) {
                    this.handleFilesAdded(e.target.files);
                    e.target.value = ''; // Reset input to allow re-selecting same file
                }
            });
        }

        this.setupDragAndDrop();

        // =====================================================================
        // 8. Module Event Subscriptions
        // =====================================================================
        // Playlist Events
        this.playlist.on('trackplay', () => {
            this.playCurrentTrack();
        });

        this.playlist.on('trackchange', ({ track, index }) => {
            this.updateTrackInfoDisplay(track, index);
        });

        // AudioEngine Events
        this.audioEngine.on('play', () => {
            this.updatePlayStateUI('playing');
        });

        this.audioEngine.on('pause', () => {
            this.updatePlayStateUI('paused');
        });

        this.audioEngine.on('stop', () => {
            this.updatePlayStateUI('stopped');
        });

        this.audioEngine.on('ended', () => {
            this.handleTrackEnded();
        });

        // =====================================================================
        // 9. Keyboard Shortcuts
        // =====================================================================
        window.addEventListener('keydown', (e) => this.handleKeyboardShortcut(e));
    }

    /**
     * Drag and Drop support for MP3/WAV/audio files onto playlist window
     */
    setupDragAndDrop() {
        const dropZone = this.dom.plWindow || document.body;

        const preventDefaults = (e) => {
            e.preventDefault();
            e.stopPropagation();
        };

        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, preventDefaults, false);
            document.body.addEventListener(eventName, preventDefaults, false);
        });

        const highlight = () => {
            if (this.dom.plContainer) {
                this.dom.plContainer.style.outline = '1px dashed #00FF00';
            }
        };

        const unhighlight = () => {
            if (this.dom.plContainer) {
                this.dom.plContainer.style.outline = 'none';
            }
        };

        dropZone.addEventListener('dragenter', highlight, false);
        dropZone.addEventListener('dragover', highlight, false);
        dropZone.addEventListener('dragleave', unhighlight, false);
        dropZone.addEventListener('drop', (e) => {
            unhighlight();
            const dt = e.dataTransfer;
            if (dt && dt.files && dt.files.length > 0) {
                this.handleFilesAdded(dt.files);
            }
        }, false);
    }

    /**
     * Process added audio files
     * @param {FileList|Array<File>} files 
     */
    handleFilesAdded(files) {
        const audioFiles = Array.from(files).filter(file => {
            return file.type.startsWith('audio/') || 
                   /\.(mp3|wav|ogg|flac|m4a|aac|opus|wma)$/i.test(file.name);
        });

        if (audioFiles.length === 0) {
            alert('Please select valid audio files (.mp3, .wav, .ogg, .flac).');
            return;
        }

        const addedTracks = this.playlist.addTracks(audioFiles, true);
        if (addedTracks.length > 0) {
            this.playCurrentTrack();
        }
    }

    /**
     * Toggle Play/Pause state
     */
    handlePlayPause() {
        if (this.audioEngine.isPlaying()) {
            this.handlePause();
        } else {
            this.handlePlay();
        }
    }

    /**
     * Play current track from playlist
     */
    async handlePlay() {
        if (this.audioEngine.isPaused()) {
            this.audioEngine.play();
            this.spectrumRenderer.start();
            return;
        }

        await this.playCurrentTrack();
    }

    /**
     * Starts playback of currently selected playlist track
     */
    async playCurrentTrack() {
        const track = this.playlist.getActiveTrack();
        const index = this.playlist.getActiveIndex();

        if (!track) {
            if (this.playlist.getTrackCount() > 0) {
                this.playlist.selectTrack(0, true);
                return this.playCurrentTrack();
            }
            return;
        }

        this.updateTrackInfoDisplay(track, index);

        try {
            if (track.file) {
                // User-uploaded audio file
                await this.audioEngine.playTrack(track.file);
            } else if (typeof track.synthStyle === 'number') {
                // Procedural chiptune / synth music track (0-6)
                await this.audioEngine.playTrack(track.synthStyle);
            } else {
                // Fallback procedural track index
                await this.audioEngine.playTrack(index % 7);
            }

            // Sync decoded audio duration back to playlist track if not set
            const duration = this.audioEngine.getDuration();
            if (duration > 0 && (!track.duration || track.custom)) {
                this.playlist.updateTrackDuration(index, duration);
            }

            this.spectrumRenderer.start();
            this.updatePlayStateUI('playing');
        } catch (err) {
            console.error('Playback error:', err);
        }
    }

    /**
     * Pause playback
     */
    handlePause() {
        if (this.audioEngine.isPlaying()) {
            this.audioEngine.pause();
        } else if (this.audioEngine.isPaused()) {
            this.audioEngine.play();
            this.spectrumRenderer.start();
        }
    }

    /**
     * Stop playback
     */
    handleStop() {
        this.audioEngine.stop();
        this.spectrumRenderer.stop();
        if (this.dom.sliderSeek) {
            this.dom.sliderSeek.value = 0;
        }
        if (this.dom.digitalClock) {
            this.dom.digitalClock.textContent = '00:00';
        }
        if (this.dom.timerMinus) {
            this.dom.timerMinus.textContent = '';
        }
        this.updatePlayStateUI('stopped');
    }

    /**
     * Previous track navigation
     */
    handlePrev() {
        const wasPlaying = this.audioEngine.isPlaying();
        this.playlist.prevTrack(false);
        if (wasPlaying) {
            this.playCurrentTrack();
        } else {
            const track = this.playlist.getActiveTrack();
            const index = this.playlist.getActiveIndex();
            this.updateTrackInfoDisplay(track, index);
        }
    }

    /**
     * Next track navigation
     */
    handleNext() {
        const wasPlaying = this.audioEngine.isPlaying();
        this.playlist.nextTrack(false);
        if (wasPlaying) {
            this.playCurrentTrack();
        } else {
            const track = this.playlist.getActiveTrack();
            const index = this.playlist.getActiveIndex();
            this.updateTrackInfoDisplay(track, index);
        }
    }

    /**
     * Open File Dialog trigger
     */
    handleOpen() {
        if (this.dom.fileInput) {
            this.dom.fileInput.click();
        }
    }

    /**
     * Handle track completion
     */
    handleTrackEnded() {
        if (this.playlist.isRepeat) {
            // Repeat mode: advance or replay
            this.playlist.nextTrack(false);
            this.playCurrentTrack();
        } else {
            // Advance to next track until end of playlist
            const nextIdx = this.playlist.getActiveIndex() + 1;
            if (nextIdx < this.playlist.getTrackCount()) {
                this.playlist.selectTrack(nextIdx, true);
                this.playCurrentTrack();
            } else {
                this.handleStop();
            }
        }
    }

    /**
     * Update Play/Pause/Stop LED indicator styles
     * @param {'playing'|'paused'|'stopped'} state 
     */
    updatePlayStateUI(state) {
        if (this.dom.ledPlay) {
            this.dom.ledPlay.classList.toggle('active', state === 'playing');
        }
        if (this.dom.ledPause) {
            this.dom.ledPause.classList.toggle('active', state === 'paused');
        }
        if (this.dom.ledAudioActive) {
            this.dom.ledAudioActive.classList.toggle('active', state === 'playing');
        }
    }

    /**
     * Update track title marquee and specs display
     * @param {Object} track 
     * @param {number} index 
     */
    updateTrackInfoDisplay(track, index) {
        if (!track) return;

        // Notify desktop environment of active track
        electronBridge.notifyPlaybackStatus({
            title: track.title,
            artist: track.artist,
            duration: track.duration
        });

        // Update Marquee Track Title
        if (this.dom.marqueeText) {
            const timeStr = track.durationFormatted || this.playlist.formatTime(track.duration || 0);
            const marqueeStr = `${index + 1}. ${track.title} (${timeStr}) *** WINAMP 2.91 - IT REALLY WHIPS THE LLAMA'S ASS! ***`;
            this.dom.marqueeText.textContent = marqueeStr;

            // Reset CSS animation to restart scrolling cleanly
            if (this.dom.trackMarquee) {
                this.dom.trackMarquee.style.animation = 'none';
                void this.dom.trackMarquee.offsetWidth; // Trigger reflow
                this.dom.trackMarquee.style.animation = 'marquee-scroll 18s linear infinite';
            }
        }

        // Update Specs (KBPS, KHZ, STEREO/MONO)
        if (this.dom.specKbps) {
            this.dom.specKbps.textContent = (track.bitrate || 128).toString();
        }
        if (this.dom.specKhz) {
            this.dom.specKhz.textContent = Math.round(track.sampleRate || 44).toString();
        }
        if (this.dom.modeStereo && this.dom.modeMono) {
            const isMono = track.mode === 'MONO';
            this.dom.modeMono.classList.toggle('active', isMono);
            this.dom.modeStereo.classList.toggle('active', !isMono);
        }
    }

    /**
     * Continuous 60fps clock & seek bar updater
     */
    startClockLoop() {
        const updateLoop = () => {
            if (this.audioEngine.isPlaying()) {
                const curTime = this.audioEngine.getCurrentTime();
                const duration = this.audioEngine.getDuration() || (this.playlist.getActiveTrack()?.duration || 0);

                // Update clock display
                this.updateClockDisplay(curTime, duration);

                // Update seek slider position if not being dragged by user
                if (!this.isUserSeeking && this.dom.sliderSeek && duration > 0) {
                    this.dom.sliderSeek.value = (curTime / duration) * 100;
                }
            }

            requestAnimationFrame(updateLoop);
        };

        requestAnimationFrame(updateLoop);
    }

    /**
     * Format and update 7-segment digital timer display
     * @param {number} currentTime 
     * @param {number} duration 
     */
    updateClockDisplay(currentTime, duration) {
        if (!this.dom.digitalClock) return;

        let displaySeconds = currentTime;

        if (this.timeDisplayMode === 'remaining' && duration > 0) {
            displaySeconds = Math.max(0, duration - currentTime);
            if (this.dom.timerMinus) this.dom.timerMinus.textContent = '-';
        } else {
            if (this.dom.timerMinus) this.dom.timerMinus.textContent = '';
        }

        const totalSecs = Math.floor(displaySeconds);
        const mins = Math.floor(totalSecs / 60);
        const secs = totalSecs % 60;

        const timeStr = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        this.dom.digitalClock.textContent = timeStr;
    }

    /**
     * Redraw EQ Canvas Curve
     */
    updateEqDisplay() {
        if (!this.dom.canvasEqCurve) return;

        const preamp = this.audioEngine.preampDb;
        const gains = this.audioEngine.eqGains;
        const isEnabled = this.audioEngine.eqEnabled;

        this.eqRenderer.drawCurve(this.dom.canvasEqCurve, preamp, gains, isEnabled);
    }

    /**
     * Apply Equalizer Preset values to sliders, audio engine, and canvas
     * @param {string} presetName 
     */
    applyPreset(presetName) {
        const preset = EQ_PRESETS[presetName] || EQ_PRESETS['flat'];

        // Apply Preamp
        if (this.dom.sliderPreamp) {
            this.dom.sliderPreamp.value = preset.preamp;
        }
        this.audioEngine.setPreamp(preset.preamp);

        // Apply 10 Bands
        preset.gains.forEach((gain, index) => {
            const slider = this.dom.bandSliders[index];
            if (slider) {
                slider.value = gain;
            }
            this.audioEngine.setEqGain(index, gain);
        });

        // Redraw Curve
        this.updateEqDisplay();
    }

    /**
     * Toggle visibility of modular windows (EQ, PL)
     * @param {'eq'|'pl'} winType 
     */
    toggleWindow(winType) {
        if (this.windowManager) {
            this.windowManager.toggleWindow(winType);
        } else {
            if (winType === 'eq' && this.dom.eqWindow && this.dom.btnEqToggle) {
                const isVisible = this.dom.eqWindow.style.display !== 'none';
                this.dom.eqWindow.style.display = isVisible ? 'none' : 'block';
                this.dom.btnEqToggle.classList.toggle('active', !isVisible);
            } else if (winType === 'pl' && this.dom.plWindow && this.dom.btnPlToggle) {
                const isVisible = this.dom.plWindow.style.display !== 'none';
                this.dom.plWindow.style.display = isVisible ? 'none' : 'block';
                this.dom.btnPlToggle.classList.toggle('active', !isVisible);
            }
        }
    }

    /**
     * Close specific window
     * @param {'eq'|'pl'} winType 
     */
    closeWindow(winType) {
        if (this.windowManager) {
            this.windowManager.hideWindow(winType);
        } else {
            if (winType === 'eq' && this.dom.eqWindow) {
                this.dom.eqWindow.style.display = 'none';
                if (this.dom.btnEqToggle) this.dom.btnEqToggle.classList.remove('active');
            } else if (winType === 'pl' && this.dom.plWindow) {
                this.dom.plWindow.style.display = 'none';
                if (this.dom.btnPlToggle) this.dom.btnPlToggle.classList.remove('active');
            }
        }
    }

    /**
     * Toggle Window Shade Mode for Main Player
     */
    toggleShadeMode() {
        if (this.windowManager) {
            this.windowManager.toggleShade('main');
            this.isShadeMode = this.windowManager.windows.main.isShade;
        } else {
            this.isShadeMode = !this.isShadeMode;
            const mainBody = document.querySelector('.main-body');
            if (mainBody) {
                mainBody.style.display = this.isShadeMode ? 'none' : 'block';
            }
        }
    }

    /**
     * Handle classic Winamp keyboard shortcuts
     * @param {KeyboardEvent} e 
     */
    handleKeyboardShortcut(e) {
        // Do not intercept keystrokes if typing inside text fields or selects
        if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
            return;
        }

        const key = e.key.toLowerCase();

        // Alt + G: Toggle Equalizer
        if (e.altKey && key === 'g') {
            e.preventDefault();
            this.toggleWindow('eq');
            return;
        }

        // Alt + E: Toggle Playlist
        if (e.altKey && key === 'e') {
            e.preventDefault();
            this.toggleWindow('pl');
            return;
        }

        switch (key) {
            case 'z': // Previous
                e.preventDefault();
                this.handlePrev();
                break;
            case 'x': // Play
                e.preventDefault();
                this.handlePlay();
                break;
            case 'c': // Pause
                e.preventDefault();
                this.handlePause();
                break;
            case 'v': // Stop
                e.preventDefault();
                this.handleStop();
                break;
            case 'b': // Next
                e.preventDefault();
                this.handleNext();
                break;
            case 'l': // Open / Eject
                e.preventDefault();
                this.handleOpen();
                break;
            case 's': // Shuffle
                e.preventDefault();
                if (this.dom.btnShuffle) this.dom.btnShuffle.click();
                break;
            case 'r': // Repeat
                e.preventDefault();
                if (this.dom.btnRepeat) this.dom.btnRepeat.click();
                break;
            case 'arrowup': // Volume Up (+5%)
                e.preventDefault();
                if (this.dom.sliderVolume) {
                    this.dom.sliderVolume.value = Math.min(100, parseInt(this.dom.sliderVolume.value, 10) + 5);
                    this.dom.sliderVolume.dispatchEvent(new Event('input'));
                }
                break;
            case 'arrowdown': // Volume Down (-5%)
                e.preventDefault();
                if (this.dom.sliderVolume) {
                    this.dom.sliderVolume.value = Math.max(0, parseInt(this.dom.sliderVolume.value, 10) - 5);
                    this.dom.sliderVolume.dispatchEvent(new Event('input'));
                }
                break;
            case 'arrowright': // Seek Forward (+5s)
                e.preventDefault();
                this.audioEngine.seekTo(this.audioEngine.getCurrentTime() + 5);
                break;
            case 'arrowleft': // Seek Backward (-5s)
                e.preventDefault();
                this.audioEngine.seekTo(this.audioEngine.getCurrentTime() - 5);
                break;
            default:
                break;
        }
    }
}

// Create application singleton and boot on DOM readiness
export const winampApp = new WinampApp();

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => winampApp.init());
} else {
    winampApp.init();
}

export default winampApp;
