/**
 * Winamp 2.x Canvas Spectrum Analyzer & Oscilloscope Visualizer
 * 
 * Features:
 * - 16-band gradient visualizer bars (#00FF00 -> #FFFF00 -> #FF3300)
 * - Authentic floating peak hold line physics with gravity acceleration decay
 * - Oscilloscope waveform visualizer mode
 * - Click-to-toggle visualizer mode
 * - High-DPI crisp pixel rendering
 */

export class SpectrumRenderer {
    /**
     * @param {Object} options
     * @param {number} [options.numBars=16] - Number of frequency spectrum bars
     * @param {number} [options.peakHoldFrames=10] - Delay frames before peak begins falling
     * @param {number} [options.gravity=0.4] - Downward acceleration in pixels/frame^2
     */
    constructor(options = {}) {
        this.canvas = null;
        this.ctx = null;
        this.audioEngine = null;

        this.numBars = options.numBars || 16;
        this.peakHoldFrames = options.peakHoldFrames !== undefined ? options.peakHoldFrames : 10;
        this.gravity = options.gravity || 0.4;

        // Visualizer modes: 'spectrum' | 'oscilloscope' | 'off'
        this.mode = 'spectrum';

        // Peak physics state arrays
        this.peaks = new Float32Array(this.numBars);
        this.peakVelocities = new Float32Array(this.numBars);
        this.peakHoldTimers = new Int32Array(this.numBars);

        // Fallback smoothing for bar heights
        this.barHeights = new Float32Array(this.numBars);

        // Animation frame tracker
        this.animationId = null;
        this.isRunning = false;

        // Frequency mapping bucket indices (logarithmic grouping of 64 FFT bins)
        this.bucketRanges = [
            [0, 1],    // Bar 0:  Sub-bass (approx 0 - 340 Hz)
            [1, 2],    // Bar 1:  Bass
            [2, 3],    // Bar 2:  Bass / Low-mid
            [3, 4],    // Bar 3:  Low-mid
            [4, 6],    // Bar 4:  Mid
            [6, 8],    // Bar 5:  Mid
            [8, 11],   // Bar 6:  Mid
            [11, 14],  // Bar 7:  High-mid
            [14, 18],  // Bar 8:  High-mid
            [18, 23],  // Bar 9:  Presence
            [23, 29],  // Bar 10: Presence
            [29, 35],  // Bar 11: Presence
            [35, 42],  // Bar 12: Highs / Brilliance
            [42, 49],  // Bar 13: Highs
            [49, 56],  // Bar 14: Super highs
            [56, 63]   // Bar 15: Air band (up to Nyquist)
        ];

        // Frequency compensation weights (higher frequencies naturally have lower amplitude)
        this.freqWeights = [
            1.0, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35,
            1.4, 1.45, 1.5, 1.55, 1.6, 1.65, 1.7, 1.75
        ];

        // Pre-bound loop callback for performance
        this._renderLoop = this._renderLoop.bind(this);
        this._handleClick = this._handleClick.bind(this);
    }

    /**
     * Attach renderer to HTML5 Canvas element and link with AudioEngine
     * @param {HTMLCanvasElement} canvasElement 
     * @param {Object} audioEngine 
     */
    init(canvasElement, audioEngine) {
        if (!canvasElement) {
            console.warn('SpectrumRenderer.init: No canvas element provided.');
            return this;
        }

        this.canvas = canvasElement;
        this.ctx = this.canvas.getContext('2d', { alpha: false });
        this.audioEngine = audioEngine;

        // Reset state
        this.resetPeaks();

        // Listen for canvas click to cycle through modes (Spectrum -> Oscilloscope -> Off)
        this.canvas.removeEventListener('click', this._handleClick);
        this.canvas.addEventListener('click', this._handleClick);

        // Initial clear
        this.clear();

        return this;
    }

    /**
     * Handle canvas click event to toggle visualizer modes
     */
    _handleClick() {
        this.toggleMode();
    }

    /**
     * Cycle between Spectrum Analyzer, Oscilloscope, and Off modes
     */
    toggleMode() {
        if (this.mode === 'spectrum') {
            this.setMode('oscilloscope');
        } else if (this.mode === 'oscilloscope') {
            this.setMode('off');
        } else {
            this.setMode('spectrum');
        }
        return this.mode;
    }

    /**
     * Explicitly set visualizer mode
     * @param {'spectrum'|'oscilloscope'|'off'} mode 
     */
    setMode(mode) {
        if (mode === 'spectrum' || mode === 'oscilloscope' || mode === 'off') {
            this.mode = mode;
            this.resetPeaks();
            if (!this.isRunning) {
                this.renderFrame();
            }
        }
    }

    /**
     * Get current visualizer mode
     * @returns {string}
     */
    getMode() {
        return this.mode;
    }

    /**
     * Start the animation render loop
     */
    start() {
        if (this.isRunning) {
            return;
        }
        this.isRunning = true;
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
        }
        this.animationId = requestAnimationFrame(this._renderLoop);
    }

    /**
     * Stop the animation render loop and clear the canvas
     */
    stop() {
        this.isRunning = false;
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
        this.resetPeaks();
        this.clear();
    }

    /**
     * Reset peak hold state arrays
     */
    resetPeaks() {
        this.peaks.fill(0);
        this.peakVelocities.fill(0);
        this.peakHoldTimers.fill(0);
        this.barHeights.fill(0);
    }

    /**
     * Clear canvas to pitch black LCD background
     */
    clear() {
        if (!this.ctx || !this.canvas) return;
        const width = this.canvas.width;
        const height = this.canvas.height;

        this.ctx.fillStyle = '#000000';
        this.ctx.fillRect(0, 0, width, height);

        // Draw idle baseline if in oscilloscope mode
        if (this.mode === 'oscilloscope') {
            this.ctx.strokeStyle = 'rgba(0, 80, 0, 0.4)';
            this.ctx.lineWidth = 1;
            this.ctx.beginPath();
            this.ctx.moveTo(0, Math.floor(height / 2));
            this.ctx.lineTo(width, Math.floor(height / 2));
            this.ctx.stroke();
        }
    }

    /**
     * Internal animation loop callback
     */
    _renderLoop() {
        if (!this.isRunning) {
            return;
        }

        this.renderFrame();
        this.animationId = requestAnimationFrame(this._renderLoop);
    }

    /**
     * Render a single frame based on current visualizer mode
     */
    renderFrame() {
        if (!this.ctx || !this.canvas) return;

        if (this.mode === 'off') {
            this.clear();
            return;
        }

        if (this.mode === 'oscilloscope') {
            const timeData = this.audioEngine ? this.audioEngine.getTimeDomainData() : null;
            this.drawOscilloscope(timeData);
        } else {
            // Default: spectrum analyzer mode
            const freqData = this.audioEngine ? this.audioEngine.getFrequencyData() : null;
            this.drawSpectrum(freqData);
        }
    }

    /**
     * Render the 16-band Spectrum Analyzer with floating peak hold lines
     * @param {Uint8Array|null} freqData 
     */
    drawSpectrum(freqData) {
        const width = this.canvas.width;
        const height = this.canvas.height;
        const ctx = this.ctx;

        // 1. Clear background to pitch black (#000000)
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        const isPlaying = this.audioEngine ? this.audioEngine.isPlaying() : false;

        // 2. Compute bar layout geometry
        const numBars = this.numBars;
        const barWidth = 3; // 3px wide bars
        const spacing = 1;  // 1px gap between bars
        const totalBarsWidth = numBars * barWidth + (numBars - 1) * spacing; // 16*3 + 15*1 = 63px
        const startX = Math.max(0, Math.floor((width - totalBarsWidth) / 2));

        // 3. Create vertical color gradient: #00FF00 (bottom 60%) -> #FFFF00 (mid 80%) -> #FF3300 (top 100%)
        const gradient = ctx.createLinearGradient(0, height, 0, 0);
        gradient.addColorStop(0.0, '#00FF00'); // Bottom: Green
        gradient.addColorStop(0.6, '#00FF00'); // Bottom 60%: Green
        gradient.addColorStop(0.8, '#FFFF00'); // Mid 80%: Yellow
        gradient.addColorStop(1.0, '#FF3300'); // Top 100%: Red Peak

        // 4. Process each of the 16 bars
        for (let i = 0; i < numBars; i++) {
            let rawMagnitude = 0;

            if (isPlaying && freqData && freqData.length > 0) {
                const range = this.bucketRanges[i] || [i * 2, i * 2 + 2];
                const startBin = Math.min(range[0], freqData.length - 1);
                const endBin = Math.min(range[1], freqData.length - 1);

                let sum = 0;
                let count = 0;
                for (let b = startBin; b <= endBin; b++) {
                    sum += freqData[b] || 0;
                    count++;
                }
                const avg = count > 0 ? sum / count : 0;
                rawMagnitude = (avg / 255.0) * (this.freqWeights[i] || 1.0);
            }

            // Clamp magnitude between 0.0 and 1.0
            const targetHeight = Math.min(height, Math.max(0, rawMagnitude * height));

            // Smooth bar fall-off
            if (targetHeight >= this.barHeights[i]) {
                this.barHeights[i] = targetHeight;
            } else {
                this.barHeights[i] = Math.max(0, this.barHeights[i] - 1.2);
            }

            const currentBarHeight = Math.round(this.barHeights[i]);

            // 5. Update Peak Hold Physics
            if (currentBarHeight >= this.peaks[i]) {
                this.peaks[i] = currentBarHeight;
                this.peakVelocities[i] = 0;
                this.peakHoldTimers[i] = this.peakHoldFrames;
            } else {
                if (this.peakHoldTimers[i] > 0) {
                    this.peakHoldTimers[i]--;
                } else {
                    this.peakVelocities[i] += this.gravity;
                    this.peaks[i] = Math.max(0, this.peaks[i] - this.peakVelocities[i]);
                    if (this.peaks[i] < currentBarHeight) {
                        this.peaks[i] = currentBarHeight;
                        this.peakVelocities[i] = 0;
                    }
                }
            }

            const x = startX + i * (barWidth + spacing);

            // 6. Draw vertical bar
            if (currentBarHeight > 0) {
                const barY = height - currentBarHeight;
                ctx.fillStyle = gradient;
                ctx.fillRect(x, barY, barWidth, currentBarHeight);

                // Authentic Winamp retro LED scanline effect (1px dark gap every 2px)
                ctx.fillStyle = '#000000';
                for (let scanY = height - 1; scanY >= barY; scanY -= 2) {
                    ctx.fillRect(x, scanY, barWidth, 1);
                }
            }

            // 7. Draw floating peak hold line
            const currentPeak = Math.round(this.peaks[i]);
            if (currentPeak > 0) {
                const peakY = Math.max(0, Math.min(height - 1, height - currentPeak));
                ctx.fillStyle = '#FF3300';
                ctx.fillRect(x, peakY, barWidth, 1);
            }
        }
    }

    /**
     * Render the Oscilloscope waveform line
     * @param {Uint8Array|null} timeData 
     */
    drawOscilloscope(timeData) {
        const width = this.canvas.width;
        const height = this.canvas.height;
        const ctx = this.ctx;
        const centerY = Math.floor(height / 2);

        // 1. Clear background
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        // 2. Draw subtle dark green grid center line
        ctx.strokeStyle = 'rgba(0, 60, 0, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, centerY);
        ctx.lineTo(width, centerY);
        ctx.stroke();

        // 3. If no audio is playing or timeData is unavailable, draw flat center green line
        const isPlaying = this.audioEngine ? this.audioEngine.isPlaying() : false;
        if (!isPlaying || !timeData || timeData.length === 0) {
            ctx.strokeStyle = '#00AA00';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, centerY);
            ctx.lineTo(width, centerY);
            ctx.stroke();
            return;
        }

        // 4. Draw continuous green oscilloscope waveform
        ctx.strokeStyle = '#00FF00';
        ctx.lineWidth = 1.5;
        ctx.beginPath();

        const sliceWidth = width / (timeData.length - 1);
        for (let i = 0; i < timeData.length; i++) {
            // Convert byte sample [0..255] (128 is center) to amplitude [-1.0..+1.0]
            const v = (timeData[i] - 128) / 128.0;
            const x = i * sliceWidth;
            const y = centerY + v * (height * 0.44);

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }

        ctx.stroke();
    }

    /**
     * Cleanup resources and event listeners
     */
    destroy() {
        this.stop();
        if (this.canvas) {
            this.canvas.removeEventListener('click', this._handleClick);
        }
        this.canvas = null;
        this.ctx = null;
        this.audioEngine = null;
    }
}

// Singleton export instance for direct application use
export const spectrumRenderer = new SpectrumRenderer();
