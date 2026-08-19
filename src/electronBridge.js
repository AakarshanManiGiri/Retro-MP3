/**
 * Electron Bridge - Handles IPC communication between renderer UI and Electron Main process
 * 
 * Coordinates:
 * - Global Media Keys dispatching (Play/Pause, Next, Prev, Stop)
 * - Native Open File Dialog integration (replacing standard web file picker in desktop mode)
 * - Window controls (Minimize, Close, Always On Top)
 * - Native System Tray media actions and playback status
 */

export class ElectronBridge {
    constructor() {
        this.app = null;
        this.isElectron = typeof window !== 'undefined' && !!window.electronAPI;
        this.unsubscribeMediaKeys = null;
    }

    /**
     * Initialize the Electron Bridge with WinampApp instance
     * @param {Object} appInstance - WinampApp instance
     */
    init(appInstance) {
        this.app = appInstance;

        if (!this.isElectron) {
            console.log('🌐 Running in Browser Web mode (Electron API not detected).');
            return;
        }

        console.log('⚡ Electron Bridge initialized: Desktop integration active.');

        this.bindMediaKeys();
        this.bindWindowControls();
        this.bindNativeFilePickers();
    }

    /**
     * Bind global media keys and system tray actions
     */
    bindMediaKeys() {
        if (!window.electronAPI || !window.electronAPI.onMediaKey) return;

        this.unsubscribeMediaKeys = window.electronAPI.onMediaKey((action) => {
            if (!this.app) return;

            console.log(`[ElectronBridge] Received media key action: ${action}`);

            switch (action) {
                case 'play-pause':
                    if (typeof this.app.handlePlayPause === 'function') {
                        this.app.handlePlayPause();
                    } else if (this.app.audioEngine) {
                        if (this.app.audioEngine.isPlaying()) {
                            this.app.handlePause();
                        } else {
                            this.app.handlePlay();
                        }
                    }
                    break;

                case 'next':
                    if (this.app.playlist) {
                        this.app.playlist.nextTrack(true);
                    }
                    break;

                case 'prev':
                    if (this.app.playlist) {
                        this.app.playlist.prevTrack(true);
                    }
                    break;

                case 'stop':
                    if (typeof this.app.handleStop === 'function') {
                        this.app.handleStop();
                    }
                    break;

                default:
                    console.warn(`[ElectronBridge] Unknown media action: ${action}`);
                    break;
            }
        });
    }

    /**
     * Hook native window minimize and close buttons
     */
    bindWindowControls() {
        if (!window.electronAPI) return;

        // Minimize button (support #btn-main-min and #btn-main-minimize)
        const minButtons = [
            document.getElementById('btn-main-min'),
            document.getElementById('btn-main-minimize')
        ].filter(Boolean);

        minButtons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window.electronAPI.minimizeWindow();
            });
        });

        // Close button
        const closeBtn = document.getElementById('btn-main-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window.electronAPI.closeWindow();
            });
        }
    }

    /**
     * Bind native file dialog for open/eject buttons
     */
    bindNativeFilePickers() {
        if (!window.electronAPI || !window.electronAPI.openFileDialog) return;

        const openButtons = [
            document.getElementById('btn-open'),
            document.getElementById('btn-pl-add'),
            document.getElementById('btn-pl-eject')
        ].filter(Boolean);

        openButtons.forEach(btn => {
            btn.addEventListener('click', async (e) => {
                // Intercept web file input click in Electron desktop environment
                e.preventDefault();
                e.stopImmediatePropagation();
                await this.openNativeFiles();
            }, true); // Use capture phase to intercept before web handler
        });
    }

    /**
     * Open native Electron file dialog, load audio data, and add to playlist
     */
    async openNativeFiles() {
        if (!window.electronAPI || !this.app) return;

        try {
            const filePaths = await window.electronAPI.openFileDialog();
            if (!filePaths || filePaths.length === 0) return;

            const fileObjects = [];

            for (const filePath of filePaths) {
                if (typeof window.electronAPI.readFile === 'function') {
                    const fileData = await window.electronAPI.readFile(filePath);
                    if (fileData && fileData.buffer) {
                        const fileName = fileData.name || filePath.split(/[/\\]/).pop();
                        const ext = fileName.split('.').pop().toLowerCase();
                        const mimeTypes = {
                            mp3: 'audio/mpeg',
                            wav: 'audio/wav',
                            ogg: 'audio/ogg',
                            flac: 'audio/flac',
                            m4a: 'audio/mp4',
                            aac: 'audio/aac',
                            opus: 'audio/opus'
                        };
                        const mimeType = mimeTypes[ext] || 'audio/mpeg';
                        const file = new File([fileData.buffer], fileName, { type: mimeType });
                        fileObjects.push(file);
                    }
                }
            }

            if (fileObjects.length > 0 && this.app.playlist) {
                const addedTracks = this.app.playlist.addTracks(fileObjects, true);
                if (addedTracks && addedTracks.length > 0) {
                    this.app.playCurrentTrack();
                }
            }
        } catch (err) {
            console.error('[ElectronBridge] Failed to open native audio files:', err);
        }
    }

    /**
     * Notify Electron main process of track title & playback status
     * @param {Object} status - { title, artist, duration, isPlaying }
     */
    notifyPlaybackStatus(status) {
        if (this.isElectron && window.electronAPI && window.electronAPI.sendPlaybackStatus) {
            window.electronAPI.sendPlaybackStatus(status);
        }
    }
}

export const electronBridge = new ElectronBridge();
export default electronBridge;
