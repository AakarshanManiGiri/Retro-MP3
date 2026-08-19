/**
 * Winamp 2.x Graphic Equalizer Spline Curve Canvas Renderer
 * 
 * Features:
 * - Real-time smooth Catmull-Rom cubic spline interpolation across 10 EQ bands + Preamp
 * - LCD pitch black background (#000000) with subtle 50% opacity grid lines
 * - Neon yellow (#FFFF00) active EQ response curve with subtle glow
 * - Disabled / bypass state rendering flat dark grey center line
 * - Dynamic canvas scaling supporting native 113x19px and High-DPI displays
 */

export class EqRenderer {
    /**
     * @param {Object} options
     * @param {string} [options.activeColor='#FFFF00'] - Curve color when EQ is enabled
     * @param {string} [options.inactiveColor='#555555'] - Curve color when EQ is disabled
     * @param {string} [options.gridColor='rgba(70, 70, 70, 0.4)'] - Subtle LCD grid color
     */
    constructor(options = {}) {
        this.canvas = null;
        this.ctx = null;

        this.activeColor = options.activeColor || '#FFFF00';
        this.inactiveColor = options.inactiveColor || '#555555';
        this.gridColor = options.gridColor || 'rgba(70, 70, 70, 0.4)';

        // Standard 10 Winamp frequency band labels
        this.bandFrequencies = [70, 180, 320, 600, 1000, 3000, 6000, 12000, 14000, 16000];
    }

    /**
     * Attach renderer to HTML5 Canvas element
     * @param {HTMLCanvasElement} canvasElement 
     */
    init(canvasElement) {
        if (!canvasElement) {
            console.warn('EqRenderer.init: No canvas element provided.');
            return this;
        }

        this.canvas = canvasElement;
        this.ctx = this.canvas.getContext('2d');
        this.drawCurve(this.canvas, 0, new Array(10).fill(0), true);

        return this;
    }

    /**
     * Draw the complete EQ response curve onto the canvas
     * 
     * @param {HTMLCanvasElement|number} canvasOrPreamp - Canvas element or preampDb (if already initialized)
     * @param {number|Array<number>} preampDbOrGains - Preamp dB or gainsArray
     * @param {Array<number>|boolean} [gainsArrayOrEnabled] - Array of 10 band gains in dB (-12 to +12)
     * @param {boolean} [isEnabled=true] - Whether EQ is active or bypassed
     */
    drawCurve(canvasOrPreamp, preampDbOrGains, gainsArrayOrEnabled, isEnabled = true) {
        let canvas = this.canvas;
        let preampDb = 0;
        let gainsArray = new Array(10).fill(0);
        let enabled = true;

        if (canvasOrPreamp instanceof HTMLCanvasElement) {
            canvas = canvasOrPreamp;
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            preampDb = typeof preampDbOrGains === 'number' ? preampDbOrGains : 0;
            gainsArray = Array.isArray(gainsArrayOrEnabled) ? gainsArrayOrEnabled : new Array(10).fill(0);
            enabled = typeof isEnabled === 'boolean' ? isEnabled : true;
        } else if (typeof canvasOrPreamp === 'number') {
            preampDb = canvasOrPreamp;
            gainsArray = Array.isArray(preampDbOrGains) ? preampDbOrGains : new Array(10).fill(0);
            enabled = typeof gainsArrayOrEnabled === 'boolean' ? gainsArrayOrEnabled : true;
        }

        if (!canvas || !this.ctx) {
            return;
        }

        const ctx = this.ctx;
        const width = canvas.width;
        const height = canvas.height;
        const centerY = height / 2;

        // 1. Clear background with pitch black LCD (#000000)
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        // 2. Draw subtle 50% opacity dark grey LCD grid lines
        this._drawGrid(ctx, width, height);

        // 3. If EQ is disabled / bypassed: draw flat dark grey center line (0 dB)
        if (!enabled) {
            ctx.strokeStyle = this.inactiveColor;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(0, centerY);
            ctx.lineTo(width, centerY);
            ctx.stroke();
            return;
        }

        // 4. Calculate 10 band control points mapped to canvas coordinates
        const numBands = 10;
        const marginX = 5;
        const availableW = width - (marginX * 2);
        const paddingY = 1;
        const effectiveH = height - (paddingY * 2);

        const points = [];

        for (let i = 0; i < numBands; i++) {
            const bandGain = (gainsArray && gainsArray[i] !== undefined) ? Number(gainsArray[i]) : 0;
            // Effective gain = preampDb + bandGain
            const totalGain = preampDb + bandGain;
            // Clamp within [-12dB, +12dB]
            const clampedGain = Math.max(-12, Math.min(12, totalGain));

            // Map dB to Y coordinate: +12dB -> top (paddingY), 0dB -> centerY, -12dB -> bottom (height - paddingY)
            const x = marginX + (i / (numBands - 1)) * availableW;
            const y = centerY - (clampedGain / 12) * (effectiveH / 2);

            points.push({ x, y, gain: clampedGain });
        }

        // 5. Build smooth Catmull-Rom spline extending to canvas edges
        // Add virtual edge anchor points for smooth boundary tangents
        const extendedPoints = [
            { x: 0, y: points[0].y },
            ...points,
            { x: width, y: points[numBands - 1].y }
        ];

        // Draw Spline Curve in Bright Neon Yellow (#FFFF00)
        ctx.save();
        ctx.strokeStyle = this.activeColor;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(255, 255, 0, 0.4)';
        ctx.shadowBlur = 2;

        ctx.beginPath();
        ctx.moveTo(extendedPoints[0].x, extendedPoints[0].y);

        // Convert Catmull-Rom spline segments into Cubic Bezier curves
        for (let i = 0; i < extendedPoints.length - 1; i++) {
            const p0 = extendedPoints[Math.max(i - 1, 0)];
            const p1 = extendedPoints[i];
            const p2 = extendedPoints[i + 1];
            const p3 = extendedPoints[Math.min(i + 2, extendedPoints.length - 1)];

            // Catmull-Rom to Cubic Bezier control points
            const cp1x = p1.x + (p2.x - p0.x) / 6;
            const cp1y = p1.y + (p2.y - p0.y) / 6;
            const cp2x = p2.x - (p3.x - p1.x) / 6;
            const cp2y = p2.y - (p3.y - p1.y) / 6;

            ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
        }

        ctx.stroke();
        ctx.restore();

        // 6. Draw subtle point markers on each of the 10 EQ bands
        ctx.fillStyle = '#FFFF88';
        for (let i = 0; i < points.length; i++) {
            const pt = points[i];
            ctx.fillRect(Math.round(pt.x) - 1, Math.round(pt.y) - 1, 2, 2);
        }
    }

    /**
     * Draw LCD Grid Background Lines
     * @param {CanvasRenderingContext2D} ctx 
     * @param {number} width 
     * @param {number} height 
     */
    _drawGrid(ctx, width, height) {
        ctx.save();
        ctx.strokeStyle = this.gridColor;
        ctx.lineWidth = 1;

        // Horizontal Grid Lines (+12dB top, +6dB, 0dB center, -6dB, -12dB bottom)
        const centerY = Math.floor(height / 2);
        const yTop = 1;
        const yPlus6 = Math.floor(height * 0.25);
        const yMinus6 = Math.floor(height * 0.75);
        const yBottom = height - 1;

        // Center 0dB line (slightly more prominent)
        ctx.strokeStyle = 'rgba(90, 90, 90, 0.5)';
        ctx.beginPath();
        ctx.moveTo(0, centerY);
        ctx.lineTo(width, centerY);
        ctx.stroke();

        // Secondary horizontal dB lines
        ctx.strokeStyle = this.gridColor;
        ctx.beginPath();
        ctx.moveTo(0, yTop);
        ctx.lineTo(width, yTop);

        ctx.moveTo(0, yPlus6);
        ctx.lineTo(width, yPlus6);

        ctx.moveTo(0, yMinus6);
        ctx.lineTo(width, yMinus6);

        ctx.moveTo(0, yBottom);
        ctx.lineTo(width, yBottom);
        ctx.stroke();

        // 10 Vertical Grid Lines matching the 10 EQ frequency bands
        const marginX = 5;
        const availableW = width - (marginX * 2);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
            const x = Math.round(marginX + (i / 9) * availableW);
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
        }
        ctx.stroke();

        ctx.restore();
    }

    /**
     * Convenience method to update curve when initialized with canvas
     * @param {number} preampDb 
     * @param {Array<number>} gainsArray 
     * @param {boolean} isEnabled 
     */
    update(preampDb, gainsArray, isEnabled = true) {
        if (this.canvas) {
            this.drawCurve(this.canvas, preampDb, gainsArray, isEnabled);
        }
    }

    /**
     * Cleanup resources
     */
    destroy() {
        this.canvas = null;
        this.ctx = null;
    }
}

// Singleton export instance for direct application use
export const eqRenderer = new EqRenderer();
