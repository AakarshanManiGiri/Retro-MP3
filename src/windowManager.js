/**
 * Winamp 2.x - Window Manager & Magnetic Snapping Physics Engine
 * 
 * Implements:
 * - 2D coordinate window drag physics with 12px magnetic snap proximity detection
 * - Docking & Group Dragging: When Main window moves, all attached/docked subwindows (EQ, Playlist) move smoothly together
 * - Independent child window dragging with breakaway and re-docking snapping
 * - Window Shade Mode (collapsing window body to titlebar) with automatic docked cascade compensation
 * - Window layering (z-index bring-to-front on focus/drag)
 * - Playlist interactive resizing with min/max bounds and magnetic snap
 * - Titlebar double-click quick shade mode toggle
 */

export const SNAP_THRESHOLD = 12; // 12px proximity magnetic snap threshold
export const DOCK_TOLERANCE = 3;  // Maximum pixel gap to consider two windows attached/docked

export class WindowManager {
    constructor() {
        // Window state registry
        this.windows = {
            main: {
                id: 'main',
                element: null,
                titlebar: null,
                x: 0,
                y: 0,
                width: 275,
                height: 116,
                expandedHeight: 116,
                shadedHeight: 18,
                isShade: false,
                visible: true,
                zIndex: 10
            },
            eq: {
                id: 'eq',
                element: null,
                titlebar: null,
                x: 0,
                y: 116,
                width: 275,
                height: 116,
                expandedHeight: 116,
                shadedHeight: 18,
                isShade: false,
                visible: true,
                zIndex: 9
            },
            pl: {
                id: 'pl',
                element: null,
                titlebar: null,
                x: 0,
                y: 232,
                width: 275,
                height: 180,
                expandedHeight: 180,
                shadedHeight: 18,
                isShade: false,
                visible: true,
                zIndex: 8
            }
        };

        this.workspace = null;
        this.activeDrag = null;
        this.activeResize = null;
        this.topZIndex = 10;
        this.isInitialized = false;

        // Bound event handlers for clean listener attachment & removal
        this._handlePointerDown = this._handlePointerDown.bind(this);
        this._handlePointerMove = this._handlePointerMove.bind(this);
        this._handlePointerUp = this._handlePointerUp.bind(this);
        this._handleResizeMove = this._handleResizeMove.bind(this);
        this._handleResizeUp = this._handleResizeUp.bind(this);
        this._handleWindowResize = this._handleWindowResize.bind(this);
    }

    /**
     * Initialize the Window Manager and bind physics events
     */
    init() {
        if (this.isInitialized) return;

        this.workspace = document.querySelector('.winamp-workspace') || document.body;

        // Query window elements and titlebars
        this.windows.main.element = document.getElementById('main-window');
        this.windows.main.titlebar = document.getElementById('main-titlebar') || this.windows.main.element?.querySelector('.window-titlebar');

        this.windows.eq.element = document.getElementById('equalizer-window');
        this.windows.eq.titlebar = document.getElementById('eq-titlebar') || this.windows.eq.element?.querySelector('.window-titlebar');

        this.windows.pl.element = document.getElementById('playlist-window');
        this.windows.pl.titlebar = document.getElementById('pl-titlebar') || this.windows.pl.element?.querySelector('.window-titlebar');

        // Measure initial geometry and setup initial docked positions
        this.setupInitialLayout();

        // Bind Drag and Resize interactions
        this.bindEvents();

        this.isInitialized = true;
        console.log('⚡ Winamp Window Manager & Magnetic Physics Initialized.');
    }

    /**
     * Measure DOM elements and calculate initial centered & stacked positions
     */
    setupInitialLayout() {
        const workspaceRect = this.workspace.getBoundingClientRect();
        const startX = Math.max(10, Math.floor((workspaceRect.width - 275) / 2));
        const startY = 20;

        // Read or set default dimensions
        const winList = ['main', 'eq', 'pl'];
        let currentY = startY;

        winList.forEach(id => {
            const win = this.windows[id];
            if (!win.element) return;

            const rect = win.element.getBoundingClientRect();
            win.width = rect.width > 0 ? rect.width : 275;
            const measuredHeight = rect.height > 0 ? rect.height : win.expandedHeight;
            win.height = measuredHeight;
            win.expandedHeight = measuredHeight;

            win.x = startX;
            win.y = currentY;

            this.applyWindowPosition(win);

            currentY += win.height;
        });
    }

    /**
     * Apply coordinates and z-index to a window element
     * @param {Object} win 
     */
    applyWindowPosition(win) {
        if (!win || !win.element) return;
        win.element.style.position = 'absolute';
        win.element.style.left = `${Math.round(win.x)}px`;
        win.element.style.top = `${Math.round(win.y)}px`;
        win.element.style.zIndex = win.zIndex;
    }

    /**
     * Bind all drag, double-click shade, focus, and resize events
     */
    bindEvents() {
        Object.values(this.windows).forEach(win => {
            if (!win.element) return;

            // 1. Focus / Bring to front on pointer down anywhere on window
            win.element.addEventListener('pointerdown', () => {
                this.bringToFront(win.id);
            });

            // 2. Drag handle on Titlebar
            if (win.titlebar) {
                win.titlebar.addEventListener('pointerdown', (e) => this._handlePointerDown(e, win.id));

                // 3. Double-click titlebar to toggle shade mode
                win.titlebar.addEventListener('dblclick', (e) => {
                    if (e.target.closest('.no-drag') || e.target.closest('.window-controls') || e.target.tagName === 'BUTTON') {
                        return;
                    }
                    this.toggleShade(win.id);
                });
            }
        });

        // 4. Shade mode buttons
        const btnMainMode = document.getElementById('btn-main-mode');
        if (btnMainMode) {
            btnMainMode.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleShade('main');
            });
        }

        const btnEqMode = document.getElementById('btn-eq-mode');
        if (btnEqMode) {
            btnEqMode.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleShade('eq');
            });
        }

        const btnPlMode = document.getElementById('btn-pl-mode');
        if (btnPlMode) {
            btnPlMode.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleShade('pl');
            });
        }

        // 5. Playlist Resize Grip
        const resizeGrip = this.windows.pl.element?.querySelector('.resize-grip');
        if (resizeGrip) {
            resizeGrip.addEventListener('pointerdown', (e) => this.initPlaylistResize(e));
        }

        // 6. Window resize listener to prevent windows drifting off screen
        window.addEventListener('resize', this._handleWindowResize);
    }

    /**
     * Start dragging a window or docked group
     * @param {PointerEvent} e 
     * @param {string} windowId 
     */
    _handlePointerDown(e, windowId) {
        // Only respond to primary (left) mouse button or touch
        if (e.button !== 0 && e.button !== undefined) return;

        // Ignore clicks on buttons, controls, or .no-drag elements
        if (e.target.closest('.no-drag') || e.target.closest('.window-controls') || e.target.tagName === 'BUTTON') {
            return;
        }

        e.preventDefault();
        this.bringToFront(windowId);

        // Determine which windows should move together:
        // When dragging Main window, move all windows docked to Main (group dragging).
        // When dragging a child window (EQ or PL), drag it independently (breaks away from Main).
        let movingGroupIds = [];
        if (windowId === 'main') {
            movingGroupIds = this.getDockedGroup('main');
        } else {
            movingGroupIds = [windowId];
        }

        const startPositions = {};
        movingGroupIds.forEach(id => {
            const w = this.windows[id];
            startPositions[id] = { x: w.x, y: w.y };
        });

        this.activeDrag = {
            windowId,
            movingGroupIds,
            startPositions,
            pointerStartX: e.clientX,
            pointerStartY: e.clientY
        };

        // Attach global pointer move & up handlers
        window.addEventListener('pointermove', this._handlePointerMove, { passive: false });
        window.addEventListener('pointerup', this._handlePointerUp);
        window.addEventListener('pointercancel', this._handlePointerUp);

        // Add dragging class to workspace/body for cursor styling
        document.body.classList.add('winamp-dragging');
    }

    /**
     * Pointer move handler during drag with 12px magnetic snap physics
     * @param {PointerEvent} e 
     */
    _handlePointerMove(e) {
        if (!this.activeDrag) return;
        e.preventDefault();

        const rawDeltaX = e.clientX - this.activeDrag.pointerStartX;
        const rawDeltaY = e.clientY - this.activeDrag.pointerStartY;

        // Calculate magnetic snapping against stationary windows & boundaries
        const { snapOffsetDeltaX, snapOffsetDeltaY } = this.calculateSnap(
            this.activeDrag.movingGroupIds,
            this.activeDrag.startPositions,
            rawDeltaX,
            rawDeltaY
        );

        const finalDeltaX = rawDeltaX + snapOffsetDeltaX;
        const finalDeltaY = rawDeltaY + snapOffsetDeltaY;

        // Update positions of all windows in moving group
        this.activeDrag.movingGroupIds.forEach(id => {
            const win = this.windows[id];
            const startPos = this.activeDrag.startPositions[id];
            win.x = startPos.x + finalDeltaX;
            win.y = startPos.y + finalDeltaY;
            this.applyWindowPosition(win);
        });
    }

    /**
     * Pointer up handler: finalize drag
     */
    _handlePointerUp() {
        if (!this.activeDrag) return;

        window.removeEventListener('pointermove', this._handlePointerMove);
        window.removeEventListener('pointerup', this._handlePointerUp);
        window.removeEventListener('pointercancel', this._handlePointerUp);

        document.body.classList.remove('winamp-dragging');
        this.activeDrag = null;
    }

    /**
     * Compute magnetic snapping adjustments for moving windows against stationary windows
     * @param {string[]} movingGroupIds 
     * @param {Object} startPositions 
     * @param {number} deltaX 
     * @param {number} deltaY 
     * @returns {{ snapOffsetDeltaX: number, snapOffsetDeltaY: number }}
     */
    calculateSnap(movingGroupIds, startPositions, deltaX, deltaY) {
        // Collect stationary visible windows
        const stationaryWindows = Object.values(this.windows).filter(
            w => w.visible && w.element && !movingGroupIds.includes(w.id)
        );

        let bestSnapX = 0;
        let minDiffX = SNAP_THRESHOLD + 1;

        let bestSnapY = 0;
        let minDiffY = SNAP_THRESHOLD + 1;

        // 1. Check Magnetic Snapping against Stationary Windows
        movingGroupIds.forEach(movingId => {
            const movingWin = this.windows[movingId];
            const startPos = startPositions[movingId];

            const mx1 = startPos.x + deltaX;
            const mx2 = mx1 + movingWin.width;
            const my1 = startPos.y + deltaY;
            const my2 = my1 + movingWin.height;

            stationaryWindows.forEach(statWin => {
                const sx1 = statWin.x;
                const sx2 = sx1 + statWin.width;
                const sy1 = statWin.y;
                const sy2 = sy1 + statWin.height;

                // Vertical overlap or proximity check for horizontal snapping
                const verticalOverlap = Math.min(my2, sy2) - Math.max(my1, sy1);
                const isVerticallyNear = verticalOverlap > -SNAP_THRESHOLD;

                if (isVerticallyNear) {
                    // Check Left-to-Left
                    const diffLL = sx1 - mx1;
                    if (Math.abs(diffLL) <= SNAP_THRESHOLD && Math.abs(diffLL) < minDiffX) {
                        minDiffX = Math.abs(diffLL);
                        bestSnapX = diffLL;
                    }
                    // Check Left-to-Right (dock to right edge of stationary)
                    const diffLR = sx2 - mx1;
                    if (Math.abs(diffLR) <= SNAP_THRESHOLD && Math.abs(diffLR) < minDiffX) {
                        minDiffX = Math.abs(diffLR);
                        bestSnapX = diffLR;
                    }
                    // Check Right-to-Left (dock to left edge of stationary)
                    const diffRL = sx1 - mx2;
                    if (Math.abs(diffRL) <= SNAP_THRESHOLD && Math.abs(diffRL) < minDiffX) {
                        minDiffX = Math.abs(diffRL);
                        bestSnapX = diffRL;
                    }
                    // Check Right-to-Right
                    const diffRR = sx2 - mx2;
                    if (Math.abs(diffRR) <= SNAP_THRESHOLD && Math.abs(diffRR) < minDiffX) {
                        minDiffX = Math.abs(diffRR);
                        bestSnapX = diffRR;
                    }
                }

                // Horizontal overlap or proximity check for vertical snapping
                const horizontalOverlap = Math.min(mx2, sx2) - Math.max(mx1, sx1);
                const isHorizontallyNear = horizontalOverlap > -SNAP_THRESHOLD;

                if (isHorizontallyNear) {
                    // Check Top-to-Top
                    const diffTT = sy1 - my1;
                    if (Math.abs(diffTT) <= SNAP_THRESHOLD && Math.abs(diffTT) < minDiffY) {
                        minDiffY = Math.abs(diffTT);
                        bestSnapY = diffTT;
                    }
                    // Check Top-to-Bottom (dock underneath stationary)
                    const diffTB = sy2 - my1;
                    if (Math.abs(diffTB) <= SNAP_THRESHOLD && Math.abs(diffTB) < minDiffY) {
                        minDiffY = Math.abs(diffTB);
                        bestSnapY = diffTB;
                    }
                    // Check Bottom-to-Top (dock above stationary)
                    const diffBT = sy1 - my2;
                    if (Math.abs(diffBT) <= SNAP_THRESHOLD && Math.abs(diffBT) < minDiffY) {
                        minDiffY = Math.abs(diffBT);
                        bestSnapY = diffBT;
                    }
                    // Check Bottom-to-Bottom
                    const diffBB = sy2 - my2;
                    if (Math.abs(diffBB) <= SNAP_THRESHOLD && Math.abs(diffBB) < minDiffY) {
                        minDiffY = Math.abs(diffBB);
                        bestSnapY = diffBB;
                    }
                }
            });

            // 2. Check Boundary Snapping (Left = 0, Top = 0)
            const diffBoundaryLeft = 0 - mx1;
            if (Math.abs(diffBoundaryLeft) <= SNAP_THRESHOLD && Math.abs(diffBoundaryLeft) < minDiffX) {
                minDiffX = Math.abs(diffBoundaryLeft);
                bestSnapX = diffBoundaryLeft;
            }

            const diffBoundaryTop = 0 - my1;
            if (Math.abs(diffBoundaryTop) <= SNAP_THRESHOLD && Math.abs(diffBoundaryTop) < minDiffY) {
                minDiffY = Math.abs(diffBoundaryTop);
                bestSnapY = diffBoundaryTop;
            }
        });

        return {
            snapOffsetDeltaX: bestSnapX,
            snapOffsetDeltaY: bestSnapY
        };
    }

    /**
     * Find all windows transitively docked to root window using Breadth-First Search
     * @param {string} rootId 
     * @returns {string[]}
     */
    getDockedGroup(rootId) {
        const visited = new Set([rootId]);
        const queue = [rootId];

        while (queue.length > 0) {
            const currentId = queue.shift();
            const currentWin = this.windows[currentId];
            if (!currentWin || !currentWin.visible) continue;

            Object.values(this.windows).forEach(otherWin => {
                if (!otherWin.visible || visited.has(otherWin.id) || !otherWin.element) return;

                if (this.areWindowsDocked(currentWin, otherWin)) {
                    visited.add(otherWin.id);
                    queue.push(otherWin.id);
                }
            });
        }

        return Array.from(visited);
    }

    /**
     * Check if two windows are touching/docked along any edge
     * @param {Object} w1 
     * @param {Object} w2 
     * @returns {boolean}
     */
    areWindowsDocked(w1, w2) {
        if (!w1 || !w2 || !w1.visible || !w2.visible) return false;

        const w1Right = w1.x + w1.width;
        const w1Bottom = w1.y + w1.height;
        const w2Right = w2.x + w2.width;
        const w2Bottom = w2.y + w2.height;

        // Vertical Contact (Top/Bottom adjacent with horizontal overlap)
        const isTopBottomTouching = (
            Math.abs(w1Bottom - w2.y) <= DOCK_TOLERANCE ||
            Math.abs(w2Bottom - w1.y) <= DOCK_TOLERANCE
        );
        const horizontalOverlap = Math.min(w1Right, w2Right) - Math.max(w1.x, w2.x);

        if (isTopBottomTouching && horizontalOverlap >= 10) {
            return true;
        }

        // Horizontal Contact (Left/Right adjacent with vertical overlap)
        const isLeftRightTouching = (
            Math.abs(w1Right - w2.x) <= DOCK_TOLERANCE ||
            Math.abs(w2Right - w1.x) <= DOCK_TOLERANCE
        );
        const verticalOverlap = Math.min(w1Bottom, w2Bottom) - Math.max(w1.y, w2.y);

        if (isLeftRightTouching && verticalOverlap >= 10) {
            return true;
        }

        return false;
    }

    /**
     * Toggle Window Shade Mode (collapsing window content while retaining titlebar)
     * @param {string} windowId - 'main' | 'eq' | 'pl'
     */
    toggleShade(windowId) {
        const win = this.windows[windowId];
        if (!win || !win.element) return;

        const oldHeight = win.height;
        win.isShade = !win.isShade;

        // Toggle CSS class on element
        win.element.classList.toggle('window-shade', win.isShade);

        // Update target height
        const newHeight = win.isShade ? win.shadedHeight : win.expandedHeight;
        win.height = newHeight;

        // Calculate height delta
        const heightDelta = newHeight - oldHeight;

        // If other windows were docked directly underneath this window,
        // adjust their Y coordinates so they remain neatly docked!
        const winBottomOld = win.y + oldHeight;
        Object.values(this.windows).forEach(otherWin => {
            if (otherWin.id === windowId || !otherWin.visible) return;

            // Check if otherWin was docked directly below win
            const isDockedUnderneath = (
                Math.abs(otherWin.y - winBottomOld) <= DOCK_TOLERANCE &&
                (Math.min(win.x + win.width, otherWin.x + otherWin.width) - Math.max(win.x, otherWin.x) >= 10)
            );

            if (isDockedUnderneath) {
                otherWin.y += heightDelta;
                this.applyWindowPosition(otherWin);

                // If a third window was docked under otherWin, adjust it too
                Object.values(this.windows).forEach(thirdWin => {
                    if (thirdWin.id === windowId || thirdWin.id === otherWin.id || !thirdWin.visible) return;
                    const otherBottomOld = otherWin.y + otherWin.height - heightDelta;
                    if (Math.abs(thirdWin.y - otherBottomOld) <= DOCK_TOLERANCE) {
                        thirdWin.y += heightDelta;
                        this.applyWindowPosition(thirdWin);
                    }
                });
            }
        });

        // Update mode toggle button icon / aria-label if applicable
        const modeBtn = win.element.querySelector('.btn-mode');
        if (modeBtn) {
            modeBtn.setAttribute('aria-expanded', (!win.isShade).toString());
            modeBtn.textContent = win.isShade ? '▼' : '▲';
        }
    }

    /**
     * Bring window (and any windows docked to it) to the front
     * @param {string} windowId 
     */
    bringToFront(windowId) {
        const group = this.getDockedGroup(windowId);
        group.forEach(id => {
            const win = this.windows[id];
            if (win && win.element) {
                this.topZIndex += 1;
                win.zIndex = this.topZIndex;
                win.element.style.zIndex = win.zIndex;
            }
        });
    }

    /**
     * Toggle visibility of modular window (EQ, PL)
     * @param {string} windowId 
     * @param {boolean} [forceState]
     */
    toggleWindow(windowId, forceState = null) {
        const win = this.windows[windowId];
        if (!win || !win.element) return;

        const isVisible = forceState !== null ? forceState : !win.visible;
        win.visible = isVisible;
        win.element.style.display = isVisible ? 'block' : 'none';

        // Bring to front when opened
        if (isVisible) {
            this.bringToFront(windowId);
        }

        // Sync toggle button active states in Main Window
        if (windowId === 'eq') {
            const btnEq = document.getElementById('btn-eq-toggle');
            if (btnEq) btnEq.classList.toggle('active', isVisible);
        } else if (windowId === 'pl') {
            const btnPl = document.getElementById('btn-pl-toggle');
            if (btnPl) btnPl.classList.toggle('active', isVisible);
        }
    }

    /**
     * Hide specific window
     * @param {string} windowId 
     */
    hideWindow(windowId) {
        this.toggleWindow(windowId, false);
    }

    /**
     * Show specific window
     * @param {string} windowId 
     */
    showWindow(windowId) {
        this.toggleWindow(windowId, true);
    }

    /**
     * Initialize Playlist interactive resizing
     * @param {PointerEvent} e 
     */
    initPlaylistResize(e) {
        e.preventDefault();
        e.stopPropagation();

        const plWin = this.windows.pl;
        if (!plWin || !plWin.element) return;

        this.activeResize = {
            startWidth: plWin.width,
            startHeight: plWin.height,
            pointerStartX: e.clientX,
            pointerStartY: e.clientY
        };

        window.addEventListener('pointermove', this._handleResizeMove, { passive: false });
        window.addEventListener('pointerup', this._handleResizeUp);
        window.addEventListener('pointercancel', this._handleResizeUp);
    }

    /**
     * Handle Playlist dynamic resize movement
     * @param {PointerEvent} e 
     */
    _handleResizeMove(e) {
        if (!this.activeResize) return;
        e.preventDefault();

        const deltaY = e.clientY - this.activeResize.pointerStartY;
        const deltaX = e.clientX - this.activeResize.pointerStartX;

        const plWin = this.windows.pl;

        // Min & Max bounds for Playlist
        const minHeight = 116;
        const maxHeight = 500;
        const minWidth = 275;
        const maxWidth = 550;

        let newHeight = Math.max(minHeight, Math.min(maxHeight, this.activeResize.startHeight + deltaY));
        let newWidth = Math.max(minWidth, Math.min(maxWidth, this.activeResize.startWidth + deltaX));

        // Magnetic snap width back to standard 275px
        if (Math.abs(newWidth - 275) <= SNAP_THRESHOLD) {
            newWidth = 275;
        }

        plWin.width = newWidth;
        plWin.height = newHeight;
        plWin.expandedHeight = newHeight;

        plWin.element.style.width = `${newWidth}px`;
        plWin.element.style.height = `${newHeight}px`;

        // Update playlist table container height
        const plContainer = plWin.element.querySelector('.playlist-container');
        if (plContainer) {
            const headerHeight = 14;
            const footerHeight = 48;
            const padding = 12;
            const containerHeight = Math.max(40, newHeight - headerHeight - footerHeight - padding);
            plContainer.style.height = `${containerHeight}px`;
        }
    }

    /**
     * Finalize Playlist resizing
     */
    _handleResizeUp() {
        if (!this.activeResize) return;

        window.removeEventListener('pointermove', this._handleResizeMove);
        window.removeEventListener('pointerup', this._handleResizeUp);
        window.removeEventListener('pointercancel', this._handleResizeUp);

        this.activeResize = null;
    }

    /**
     * Keep windows from moving completely offscreen when viewport resizes
     */
    _handleWindowResize() {
        const workspaceRect = this.workspace.getBoundingClientRect();
        Object.values(this.windows).forEach(win => {
            if (!win.element || !win.visible) return;
            if (win.x > workspaceRect.width - 40) {
                win.x = Math.max(0, workspaceRect.width - win.width);
                this.applyWindowPosition(win);
            }
        });
    }

    /**
     * Get bounding box for a specific window
     * @param {string} windowId 
     * @returns {Object|null}
     */
    getWindowRect(windowId) {
        const win = this.windows[windowId];
        if (!win) return null;
        return {
            x: win.x,
            y: win.y,
            width: win.width,
            height: win.height,
            isShade: win.isShade,
            visible: win.visible
        };
    }
}

export const windowManager = new WindowManager();
export default windowManager;
