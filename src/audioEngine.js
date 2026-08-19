/**
 * Winamp 2.x Web Audio API Engine & Procedural Sound Synthesizer
 * 
 * DSP Pipeline Graph:
 *   AudioSource (AudioBufferSourceNode / Oscillator)
 *     -> PreampNode (GainNode, -12dB to +12dB)
 *     -> 10 x BiquadFilterNodes (70Hz, 180Hz, 320Hz, 600Hz, 1kHz, 3kHz, 6kHz, 12kHz, 14kHz, 16kHz)
 *     -> StereoPannerNode (-1.0 to +1.0)
 *     -> MasterGainNode (0.0 to 1.0)
 *     -> AnalyserNode (FFT Spectrum / Oscilloscope data)
 *     -> Destination (AudioContext.destination)
 */

export const EQ_FREQUENCIES = [70, 180, 320, 600, 1000, 3000, 6000, 12000, 14000, 16000];

export class AudioEngine {
    constructor() {
        this.audioCtx = null;
        this.preampNode = null;
        this.eqFilters = [];
        this.pannerNode = null;
        this.masterGain = null;
        this.analyser = null;

        // Source & Playback state
        this.sourceNode = null;
        this.currentBuffer = null;
        this.currentTrackId = null;
        this.startTime = 0;
        this.pauseOffset = 0;
        this.playbackState = 'stopped'; // 'playing' | 'paused' | 'stopped'
        this.volume = 0.78; // Default 78% (matches Winamp default UI slider)
        this.balance = 0.0;
        this.preampDb = 0.0;
        this.eqGains = new Array(10).fill(0.0);
        this.eqEnabled = true;

        // Frequency & waveform data cache
        this.freqDataArray = null;
        this.timeDataArray = null;

        // Synth audio buffer cache to avoid re-rendering
        this.synthBufferCache = new Map();

        // Event listeners
        this.listeners = {
            play: [],
            pause: [],
            stop: [],
            ended: [],
            timeupdate: [],
            statechange: [],
            trackloaded: []
        };

        this.timeUpdateTimer = null;
    }

    /**
     * Initialize the Web Audio Context and build DSP graph.
     * Safe to call multiple times; will only initialize once or resume if suspended.
     */
    init() {
        if (!this.audioCtx) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) {
                console.error('Web Audio API is not supported in this browser.');
                return false;
            }

            this.audioCtx = new AudioContextClass();

            // 1. Preamp Gain Node
            this.preampNode = this.audioCtx.createGain();
            this.setPreamp(this.preampDb);

            // 2. 10-Band Graphic Equalizer (BiquadFilterNodes)
            this.eqFilters = EQ_FREQUENCIES.map((freq, index) => {
                const filter = this.audioCtx.createBiquadFilter();
                filter.type = 'peaking';
                filter.frequency.value = freq;
                filter.Q.value = 1.4; // Winamp standard Q-factor for 10-band octave spacing
                filter.gain.value = this.eqGains[index] || 0;
                return filter;
            });

            // Connect Preamp -> Filter 0 -> Filter 1 -> ... -> Filter 9
            this.preampNode.connect(this.eqFilters[0]);
            for (let i = 0; i < this.eqFilters.length - 1; i++) {
                this.eqFilters[i].connect(this.eqFilters[i + 1]);
            }

            // 3. Stereo Panner Node
            if (this.audioCtx.createStereoPanner) {
                this.pannerNode = this.audioCtx.createStereoPanner();
                this.pannerNode.pan.value = this.balance;
            } else {
                // Fallback for browsers without StereoPanner
                this.pannerNode = this.audioCtx.createGain();
            }

            this.eqFilters[this.eqFilters.length - 1].connect(this.pannerNode);

            // 4. Master Volume Gain Node
            this.masterGain = this.audioCtx.createGain();
            this.masterGain.gain.value = this.volume;
            this.pannerNode.connect(this.masterGain);

            // 5. Analyser Node for Spectrum Visualizer and Oscilloscope
            this.analyser = this.audioCtx.createAnalyser();
            this.analyser.fftSize = 128; // 64 frequency bins (ideal for 76-pixel Winamp VFD)
            this.analyser.smoothingTimeConstant = 0.8;
            this.analyser.minDecibels = -90;
            this.analyser.maxDecibels = -10;

            this.freqDataArray = new Uint8Array(this.analyser.frequencyBinCount);
            this.timeDataArray = new Uint8Array(this.analyser.frequencyBinCount);

            this.masterGain.connect(this.analyser);

            // 6. Connect to Audio Destination (Speakers / Headphones)
            this.analyser.connect(this.audioCtx.destination);
        }

        if (this.audioCtx.state === 'suspended') {
            this.audioCtx.resume();
        }

        return true;
    }

    /**
     * Load an audio file (MP3, WAV, OGG, FLAC) from user's filesystem
     * @param {File|Blob} file 
     * @returns {Promise<AudioBuffer>}
     */
    async loadAudioFile(file) {
        this.init();
        try {
            const arrayBuffer = await file.arrayBuffer();
            const decodedBuffer = await this.audioCtx.decodeAudioData(arrayBuffer);
            this.currentBuffer = decodedBuffer;
            this.pauseOffset = 0;
            this.emit('trackloaded', {
                buffer: decodedBuffer,
                duration: decodedBuffer.duration,
                name: file.name,
                size: file.size,
                type: file.type
            });
            return decodedBuffer;
        } catch (error) {
            console.error('Failed to decode audio file:', error);
            throw error;
        }
    }

    /**
     * Set the current AudioBuffer directly (e.g. from synth generator)
     * @param {AudioBuffer} audioBuffer 
     * @param {string|number} trackId 
     */
    setBuffer(audioBuffer, trackId = null) {
        this.init();
        this.currentBuffer = audioBuffer;
        this.currentTrackId = trackId;
        this.pauseOffset = 0;
        this.emit('trackloaded', {
            buffer: audioBuffer,
            duration: audioBuffer ? audioBuffer.duration : 0,
            trackId
        });
    }

    /**
     * Starts playing either a loaded AudioBuffer or procedural synth track
     * @param {AudioBuffer|number|File} audioSource 
     * @param {boolean} isBuffer 
     */
    async playTrack(audioSource, isBuffer = false) {
        this.init();

        if (audioSource instanceof AudioBuffer) {
            this.setBuffer(audioSource);
        } else if (typeof audioSource === 'number') {
            // Procedural chiptune / synth track index (0-6)
            let buffer = this.synthBufferCache.get(audioSource);
            if (!buffer) {
                buffer = this.generateSynthBuffer(audioSource);
                this.synthBufferCache.set(audioSource, buffer);
            }
            this.setBuffer(buffer, audioSource);
        } else if (audioSource instanceof File || audioSource instanceof Blob) {
            await this.loadAudioFile(audioSource);
        }

        this.seekTo(0);
        return this.play();
    }

    /**
     * Start or resume playback
     */
    play() {
        this.init();

        if (this.playbackState === 'playing') {
            return true;
        }

        if (!this.currentBuffer) {
            // If no buffer loaded, generate default track 0
            const defaultBuf = this.generateSynthBuffer(0);
            this.setBuffer(defaultBuf, 0);
        }

        try {
            // Create a new one-shot AudioBufferSourceNode
            this.sourceNode = this.audioCtx.createBufferSource();
            this.sourceNode.buffer = this.currentBuffer;

            // Connect to Preamp node
            this.sourceNode.connect(this.preampNode);

            // Handle track ending naturally
            this.sourceNode.onended = () => {
                if (this.playbackState === 'playing') {
                    // Check if actually reached the end of buffer
                    const curTime = this.getCurrentTime();
                    const duration = this.getDuration();
                    if (curTime >= duration - 0.25 || duration === 0) {
                        this.playbackState = 'stopped';
                        this.pauseOffset = 0;
                        this._stopTimeUpdate();
                        this.emit('ended');
                        this.emit('statechange', 'stopped');
                    }
                }
            };

            const offset = Math.min(this.pauseOffset, this.currentBuffer.duration);
            this.sourceNode.start(0, offset);
            this.startTime = this.audioCtx.currentTime - offset;
            this.playbackState = 'playing';

            this._startTimeUpdate();
            this.emit('play');
            this.emit('statechange', 'playing');
            return true;
        } catch (err) {
            console.error('Error starting audio playback:', err);
            return false;
        }
    }

    /**
     * Pause playback and retain current position
     */
    pause() {
        if (this.playbackState !== 'playing') {
            return;
        }

        if (this.sourceNode) {
            try {
                this.sourceNode.onended = null;
                this.sourceNode.stop();
                this.sourceNode.disconnect();
            } catch (e) {
                // Ignore if already stopped
            }
            this.sourceNode = null;
        }

        this.pauseOffset = (this.audioCtx.currentTime - this.startTime) % (this.getDuration() || 1);
        this.playbackState = 'paused';

        this._stopTimeUpdate();
        this.emit('pause');
        this.emit('statechange', 'paused');
    }

    /**
     * Stop playback and reset position to beginning
     */
    stop() {
        if (this.sourceNode) {
            try {
                this.sourceNode.onended = null;
                this.sourceNode.stop();
                this.sourceNode.disconnect();
            } catch (e) {
                // Ignore if already stopped
            }
            this.sourceNode = null;
        }

        this.pauseOffset = 0;
        this.playbackState = 'stopped';

        this._stopTimeUpdate();
        this.emit('stop');
        this.emit('statechange', 'stopped');
    }

    /**
     * Seek to a specific timestamp in seconds
     * @param {number} seconds 
     */
    seekTo(seconds) {
        const duration = this.getDuration();
        const target = Math.max(0, Math.min(duration, seconds));

        if (this.playbackState === 'playing') {
            // Stop current source and immediately start new source at new offset
            if (this.sourceNode) {
                try {
                    this.sourceNode.onended = null;
                    this.sourceNode.stop();
                    this.sourceNode.disconnect();
                } catch (e) {}
                this.sourceNode = null;
            }

            this.pauseOffset = target;
            this.sourceNode = this.audioCtx.createBufferSource();
            this.sourceNode.buffer = this.currentBuffer;
            this.sourceNode.connect(this.preampNode);

            this.sourceNode.onended = () => {
                if (this.playbackState === 'playing') {
                    const curTime = this.getCurrentTime();
                    const dur = this.getDuration();
                    if (curTime >= dur - 0.25 || dur === 0) {
                        this.playbackState = 'stopped';
                        this.pauseOffset = 0;
                        this._stopTimeUpdate();
                        this.emit('ended');
                        this.emit('statechange', 'stopped');
                    }
                }
            };

            this.sourceNode.start(0, target);
            this.startTime = this.audioCtx.currentTime - target;
        } else {
            this.pauseOffset = target;
        }

        this.emit('timeupdate', this.getCurrentTime());
    }

    /**
     * Set Master Volume (0.0 to 1.0)
     * @param {number} val 
     */
    setVolume(val) {
        const clamped = Math.max(0, Math.min(1, val));
        this.volume = clamped;
        if (this.masterGain && this.audioCtx) {
            this.masterGain.gain.setValueAtTime(clamped, this.audioCtx.currentTime);
        }
    }

    /**
     * Set Stereo Balance (-1.0 left to +1.0 right)
     * @param {number} val 
     */
    setBalance(val) {
        const clamped = Math.max(-1, Math.min(1, val));
        this.balance = clamped;
        if (this.pannerNode && this.pannerNode.pan && this.audioCtx) {
            this.pannerNode.pan.setValueAtTime(clamped, this.audioCtx.currentTime);
        }
    }

    /**
     * Set Preamp gain in decibels (-12 dB to +12 dB)
     * Gain = 10 ^ (dB / 20)
     * @param {number} dbVal 
     */
    setPreamp(dbVal) {
        this.preampDb = dbVal;
        if (this.preampNode && this.audioCtx) {
            // Linear gain conversion from decibels
            const linearGain = Math.pow(10, dbVal / 20);
            this.preampNode.gain.setValueAtTime(linearGain, this.audioCtx.currentTime);
        }
    }

    /**
     * Set EQ filter gain for a specific band index (0 to 9) in dB (-12 to +12)
     * @param {number} index 
     * @param {number} dbVal 
     */
    setEqGain(index, dbVal) {
        if (index >= 0 && index < 10) {
            this.eqGains[index] = dbVal;
            if (this.eqFilters[index] && this.audioCtx) {
                const effectiveGain = this.eqEnabled ? dbVal : 0;
                this.eqFilters[index].gain.setValueAtTime(effectiveGain, this.audioCtx.currentTime);
            }
        }
    }

    /**
     * Enable or bypass the 10-band Equalizer
     * @param {boolean} enabled 
     */
    setEqEnabled(enabled) {
        this.eqEnabled = !!enabled;
        if (this.eqFilters && this.audioCtx) {
            this.eqFilters.forEach((filter, i) => {
                const gain = this.eqEnabled ? this.eqGains[i] : 0;
                filter.gain.setValueAtTime(gain, this.audioCtx.currentTime);
            });
        }
    }

    /**
     * Returns the frequency spectrum byte data (0-255) for visualizer rendering
     * @returns {Uint8Array}
     */
    getFrequencyData() {
        if (!this.analyser || !this.freqDataArray) {
            return new Uint8Array(64);
        }
        this.analyser.getByteFrequencyData(this.freqDataArray);
        return this.freqDataArray;
    }

    /**
     * Returns time-domain waveform data (0-255) for oscilloscope rendering
     * @returns {Uint8Array}
     */
    getTimeDomainData() {
        if (!this.analyser || !this.timeDataArray) {
            return new Uint8Array(64).fill(128);
        }
        this.analyser.getByteTimeDomainData(this.timeDataArray);
        return this.timeDataArray;
    }

    /**
     * Get current playback position in seconds
     * @returns {number}
     */
    getCurrentTime() {
        if (this.playbackState === 'playing') {
            const dur = this.getDuration();
            const elapsed = this.audioCtx.currentTime - this.startTime;
            return dur > 0 ? Math.min(dur, Math.max(0, elapsed)) : Math.max(0, elapsed);
        }
        return this.pauseOffset;
    }

    /**
     * Get duration of current audio buffer in seconds
     * @returns {number}
     */
    getDuration() {
        return this.currentBuffer ? this.currentBuffer.duration : 0;
    }

    /**
     * Get playback state
     */
    isPlaying() {
        return this.playbackState === 'playing';
    }

    isPaused() {
        return this.playbackState === 'paused';
    }

    isStopped() {
        return this.playbackState === 'stopped';
    }

    // =========================================================================
    // Event Emitter Helpers
    // =========================================================================
    on(event, callback) {
        if (this.listeners[event]) {
            this.listeners[event].push(callback);
        }
    }

    off(event, callback) {
        if (this.listeners[event]) {
            this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
        }
    }

    emit(event, data) {
        if (this.listeners[event]) {
            this.listeners[event].forEach(cb => {
                try {
                    cb(data);
                } catch (e) {
                    console.error(`Error in AudioEngine listener for '${event}':`, e);
                }
            });
        }
    }

    _startTimeUpdate() {
        this._stopTimeUpdate();
        this.timeUpdateTimer = setInterval(() => {
            if (this.playbackState === 'playing') {
                this.emit('timeupdate', this.getCurrentTime());
            }
        }, 100);
    }

    _stopTimeUpdate() {
        if (this.timeUpdateTimer) {
            clearInterval(this.timeUpdateTimer);
            this.timeUpdateTimer = null;
        }
    }

    // =========================================================================
    // Procedural Retro Chiptune & Synth Music Synthesis
    // =========================================================================

    /**
     * Generates rich procedural chiptune / retro electronic music buffers.
     * All 7 default Winamp playlist tracks have authentic, high-quality audio synthesized on-the-fly!
     * 
     * @param {number} styleIndex - Track index (0-6)
     * @returns {AudioBuffer}
     */
    generateSynthBuffer(styleIndex = 0) {
        this.init();

        const sampleRate = 44100;
        // Generate a high-energy, seamless multi-bar musical piece (45-60 seconds)
        const durations = [45, 52, 48, 50, 60, 42, 54]; // Duration in seconds per track
        const duration = durations[styleIndex % durations.length] || 45;
        const totalSamples = Math.floor(sampleRate * duration);

        const buffer = this.audioCtx.createBuffer(2, totalSamples, sampleRate);
        const leftChan = buffer.getChannelData(0);
        const rightChan = buffer.getChannelData(1);

        // Music configurations per track style
        const trackProfiles = [
            // Track 0: Mori Calliope - Go-Getters (High Energy Cyberpunk Electro J-Hop)
            {
                bpm: 132,
                keyFreq: 174.61, // F3
                scale: [0, 3, 5, 7, 10, 12, 15, 17], // Minor Pentatonic / Dorian
                chordRoots: [0, -4, -2, -5], // F -> Db -> Eb -> C
                leadPattern: [0, 3, 7, 10, 12, 10, 7, 3, 5, 7, 10, 12, 15, 12, 10, 7],
                bassType: 'saw',
                arpeggioSpeed: 4, // 16th notes
                leadWave: 'square',
                drumPattern: 'four_on_floor'
            },
            // Track 1: CircusP - Goodbye (Melancholic Darkwave Synthpop)
            {
                bpm: 120,
                keyFreq: 146.83, // D3
                scale: [0, 2, 3, 5, 7, 8, 10, 12], // D Natural Minor
                chordRoots: [0, -3, 3, -2], // Dm -> Bb -> F -> C
                leadPattern: [12, 10, 7, 8, 7, 5, 3, 2, 0, 3, 5, 7, 10, 8, 7, 5],
                bassType: 'pulse',
                arpeggioSpeed: 2, // 8th notes
                leadWave: 'saw',
                drumPattern: 'darkwave'
            },
            // Track 2: AmaLee - Siren (Fast Eurobeat / Anime Techno)
            {
                bpm: 146,
                keyFreq: 220.00, // A3
                scale: [0, 2, 3, 5, 7, 8, 11, 12], // A Harmonic Minor
                chordRoots: [0, -4, -2, -5], // Am -> F -> G -> Em
                leadPattern: [12, 11, 12, 7, 8, 7, 8, 5, 7, 5, 7, 3, 5, 3, 2, 0],
                bassType: 'saw',
                arpeggioSpeed: 4,
                leadWave: 'saw',
                drumPattern: 'eurobeat'
            },
            // Track 3: Crusher-P - Echo (Vocaloid Glitch Electro Pop)
            {
                bpm: 128,
                keyFreq: 130.81, // C3
                scale: [0, 3, 5, 6, 7, 10, 12, 15], // C Blues / Minor Pentatonic
                chordRoots: [0, -4, -2, 1], // Cm -> Ab -> Bb -> Db
                leadPattern: [0, 12, 10, 12, 7, 10, 6, 7, 5, 6, 3, 5, 0, 3, 5, 7],
                bassType: 'square',
                arpeggioSpeed: 4,
                leadWave: 'square',
                drumPattern: 'glitch'
            },
            // Track 4: M83 - Midnight City (Dreamy Retrowave / 80s Synth Anthem)
            {
                bpm: 105,
                keyFreq: 123.47, // B2
                scale: [0, 2, 4, 7, 9, 12, 14, 16], // B Major Pentatonic
                chordRoots: [0, -5, -3, -7], // B -> E -> G#m -> F#
                leadPattern: [16, 14, 12, 9, 12, 14, 16, 19, 16, 14, 12, 9, 7, 4, 2, 0],
                bassType: 'saw',
                arpeggioSpeed: 2,
                leadWave: 'sine_harmonics',
                drumPattern: 'synthwave'
            },
            // Track 5: Sunnexo - Please Wait (Chill Vaporwave / Lofi Chiptune)
            {
                bpm: 92,
                keyFreq: 164.81, // E3
                scale: [0, 2, 4, 7, 9, 11, 12, 14], // E Major 7th
                chordRoots: [0, 5, 2, 7], // Emaj7 -> Amaj7 -> F#m7 -> B7
                leadPattern: [12, 11, 9, 7, 4, 2, 4, 7, 9, 11, 12, 14, 11, 9, 7, 4],
                bassType: 'triangle',
                arpeggioSpeed: 2,
                leadWave: 'triangle',
                drumPattern: 'lofi'
            },
            // Track 6: Omaru Polka - Persona (Carnival Demoscene Tracker Chiptune)
            {
                bpm: 152,
                keyFreq: 196.00, // G3
                scale: [0, 2, 3, 5, 7, 8, 10, 12], // G Minor
                chordRoots: [0, 3, -4, -2], // Gm -> Bb -> Eb -> F
                leadPattern: [0, 7, 12, 15, 14, 12, 10, 7, 8, 10, 12, 14, 15, 14, 12, 10],
                bassType: 'square',
                arpeggioSpeed: 4,
                leadWave: 'square',
                drumPattern: 'tracker'
            }
        ];

        const profile = trackProfiles[styleIndex % trackProfiles.length];
        const bps = profile.bpm / 60; // Beats per second
        const beatLength = sampleRate / bps; // Samples per beat
        const sixteenthLength = beatLength / 4; // Samples per 16th note
        const barLength = beatLength * 4; // 4 beats per bar

        // Generate audio sample by sample with multi-track additive synthesis
        let phaseBass = 0;
        let phaseLead = 0;
        let phaseArp = 0;
        let phasePad1 = 0;
        let phasePad2 = 0;
        let phasePad3 = 0;

        for (let i = 0; i < totalSamples; i++) {
            const timeSec = i / sampleRate;
            const currentBeat = (i / beatLength);
            const currentBar = Math.floor(currentBeat / 4);
            const sixteenthStep = Math.floor(i / sixteenthLength) % 16;
            const chordIndex = currentBar % profile.chordRoots.length;
            const rootSemitone = profile.chordRoots[chordIndex];

            // -------------------------------------------------------------
            // 1. DRUMS (Kick, Snare/Clap, Hi-Hat, Noise Shaker)
            // -------------------------------------------------------------
            let drumL = 0;
            let drumR = 0;

            const beatFraction = currentBeat % 1.0;
            const beatSample = (i % Math.floor(beatLength));

            // Kick Drum (on beats 1, 2, 3, 4 for 4-on-the-floor, or styled)
            let isKick = false;
            if (profile.drumPattern === 'four_on_floor' || profile.drumPattern === 'eurobeat' || profile.drumPattern === 'synthwave') {
                isKick = (beatFraction < 0.25);
            } else if (profile.drumPattern === 'darkwave' || profile.drumPattern === 'lofi') {
                isKick = (currentBeat % 4 < 0.25) || ((currentBeat % 4 >= 2.5) && (currentBeat % 4 < 2.75));
            } else {
                isKick = (beatFraction < 0.25) || (sixteenthStep === 10);
            }

            if (isKick) {
                const kickEnv = Math.exp(-beatFraction * 18);
                const kickPitch = 150 * Math.exp(-beatFraction * 35) + 45;
                const kickTone = Math.sin(2 * Math.PI * kickPitch * (beatSample / sampleRate));
                const kickClick = (Math.random() * 2 - 1) * Math.exp(-beatFraction * 80) * 0.3;
                const kickOut = (kickTone + kickClick) * kickEnv * 0.9;
                drumL += kickOut;
                drumR += kickOut;
            }

            // Snare / Clap (on beats 2 & 4)
            const isSnareBeat = (Math.floor(currentBeat) % 2 === 1);
            if (isSnareBeat && beatFraction < 0.35) {
                const snareEnv = Math.exp(-beatFraction * 12);
                const snareNoise = (Math.random() * 2 - 1) * snareEnv * 0.55;
                const snareTone = Math.sin(2 * Math.PI * 185 * timeSec) * Math.exp(-beatFraction * 20) * 0.4;
                const snareOut = (snareNoise + snareTone);
                drumL += snareOut * 0.8;
                drumR += snareOut * 0.8;
            }

            // Hi-Hats (on 16th off-beats)
            const hatFraction = (i % Math.floor(sixteenthLength)) / sixteenthLength;
            const isOffbeat = (sixteenthStep % 2 === 1);
            if (isOffbeat) {
                const hatEnv = Math.exp(-hatFraction * (profile.drumPattern === 'synthwave' ? 25 : 45));
                const hatNoise = (Math.random() * 2 - 1) * hatEnv * 0.22;
                drumL += hatNoise * 0.7;
                drumR += hatNoise * 1.0; // slight stereo offset
            }

            // -------------------------------------------------------------
            // 2. BASSLINE (Pumping low end)
            // -------------------------------------------------------------
            const bassRootFreq = profile.keyFreq * Math.pow(2, (rootSemitone - 12) / 12);
            // 16th note bass rhythm
            const bassStepFraction = (i % Math.floor(sixteenthLength)) / sixteenthLength;
            const bassEnv = Math.max(0, 1 - bassStepFraction * 1.5);
            phaseBass += (2 * Math.PI * bassRootFreq) / sampleRate;
            if (phaseBass > 2 * Math.PI) phaseBass -= 2 * Math.PI;

            let bassSampleVal = 0;
            if (profile.bassType === 'saw') {
                bassSampleVal = (1 - (phaseBass / Math.PI)) * 0.6;
            } else if (profile.bassType === 'square' || profile.bassType === 'pulse') {
                bassSampleVal = (phaseBass < Math.PI ? 0.6 : -0.6);
            } else {
                bassSampleVal = Math.sin(phaseBass) * 0.8;
            }
            const bassOut = bassSampleVal * bassEnv * 0.45;

            // -------------------------------------------------------------
            // 3. RETRO CHORD PADS (Warm 3-voice polyphony)
            // -------------------------------------------------------------
            const chordRootFreq = profile.keyFreq * Math.pow(2, rootSemitone / 12);
            const chordThirdFreq = profile.keyFreq * Math.pow(2, (rootSemitone + 3) / 12);
            const chordFifthFreq = profile.keyFreq * Math.pow(2, (rootSemitone + 7) / 12);

            phasePad1 += (2 * Math.PI * chordRootFreq) / sampleRate;
            phasePad2 += (2 * Math.PI * chordThirdFreq) / sampleRate;
            phasePad3 += (2 * Math.PI * chordFifthFreq) / sampleRate;
            if (phasePad1 > 2 * Math.PI) phasePad1 -= 2 * Math.PI;
            if (phasePad2 > 2 * Math.PI) phasePad2 -= 2 * Math.PI;
            if (phasePad3 > 2 * Math.PI) phasePad3 -= 2 * Math.PI;

            // Soft saw pads with stereo chorus detune
            const padSaw1 = Math.sin(phasePad1) + 0.3 * Math.sin(phasePad1 * 2);
            const padSaw2 = Math.sin(phasePad2) + 0.25 * Math.sin(phasePad2 * 2);
            const padSaw3 = Math.sin(phasePad3) + 0.2 * Math.sin(phasePad3 * 2);
            const padSum = (padSaw1 + padSaw2 + padSaw3) * 0.12;

            // -------------------------------------------------------------
            // 4. FAST CHIPTUNE ARPEGGIATOR (16th note ping-pong)
            // -------------------------------------------------------------
            const arpNotes = [0, 3, 7, 12, 7, 3, 7, 10];
            const arpNote = arpNotes[sixteenthStep % arpNotes.length] + rootSemitone;
            const arpFreq = profile.keyFreq * Math.pow(2, (arpNote + 12) / 12);
            phaseArp += (2 * Math.PI * arpFreq) / sampleRate;
            if (phaseArp > 2 * Math.PI) phaseArp -= 2 * Math.PI;

            const arpEnv = Math.exp(-bassStepFraction * 8);
            const arpWave = (phaseArp < Math.PI ? 0.35 : -0.35);
            const arpOut = arpWave * arpEnv * 0.2;
            const arpPan = Math.sin(sixteenthStep * 0.8); // Ping-pong pan

            // -------------------------------------------------------------
            // 5. LEAD SYNTH MELODY (Catchy Hook with Vibrato & Slide)
            // -------------------------------------------------------------
            const melodyStep = Math.floor(currentBeat * 2) % profile.leadPattern.length; // 8th note melody steps
            const leadSemitone = profile.leadPattern[melodyStep] + rootSemitone;
            // Add vibrato LFO (5.5 Hz)
            const vibrato = Math.sin(2 * Math.PI * 5.5 * timeSec) * 0.35;
            const leadFreq = profile.keyFreq * Math.pow(2, (leadSemitone + 12 + vibrato) / 12);

            phaseLead += (2 * Math.PI * leadFreq) / sampleRate;
            if (phaseLead > 2 * Math.PI) phaseLead -= 2 * Math.PI;

            const leadStepFraction = (currentBeat * 2) % 1.0;
            const leadEnv = Math.min(1, leadStepFraction * 8) * Math.exp(-leadStepFraction * 2.2);

            let leadSampleVal = 0;
            if (profile.leadWave === 'square') {
                leadSampleVal = (phaseLead < Math.PI ? 0.45 : -0.45);
            } else if (profile.leadWave === 'saw') {
                leadSampleVal = (1 - (phaseLead / Math.PI)) * 0.4;
            } else {
                leadSampleVal = (Math.sin(phaseLead) + 0.4 * Math.sin(phaseLead * 2)) * 0.45;
            }
            const leadOut = leadSampleVal * leadEnv * 0.35;

            // -------------------------------------------------------------
            // STEREO MIX & MASTERING
            // -------------------------------------------------------------
            const leftMix = drumL + bassOut + padSum * 0.9 + arpOut * (0.5 - arpPan * 0.5) + leadOut * 0.95;
            const rightMix = drumR + bassOut + padSum * 1.1 + arpOut * (0.5 + arpPan * 0.5) + leadOut * 0.95;

            // Soft clipper / limiter to prevent digital distortion
            leftChan[i] = Math.tanh(leftMix * 0.75);
            rightChan[i] = Math.tanh(rightMix * 0.75);
        }

        return buffer;
    }
}

// Export singleton instance as default and named export
export const audioEngine = new AudioEngine();
export default audioEngine;
