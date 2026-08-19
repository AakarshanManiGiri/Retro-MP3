/**
 * Winamp 2.x Playlist State Manager & Track Data Module
 * 
 * Features:
 * - 7 default procedural synth / chiptune tracks matching exact spec
 * - Active track selection with .active-track class (white text, orange duration)
 * - Sequential, Shuffle (random), and Repeat (looping) playback navigation
 * - Dynamic addition of user MP3/WAV/audio files with smart title parsing
 * - Track removal, playlist clearing, and default reset
 * - Full DOM rendering for #playlist-table, #pl-total-time, and #pl-track-time
 * - Event-driven architecture with listener subscriptions
 */

/**
 * Standard 7 Spec Tracks with durations and procedural synth style indices
 */
export const DEFAULT_TRACKS = [
    {
        id: 'track-0',
        title: 'Mori Calliope - Go-Getters',
        artist: 'Mori Calliope',
        name: 'Go-Getters',
        duration: 195, // 3:15
        durationFormatted: '3:15',
        synthStyle: 0,
        file: null,
        custom: false,
        bitrate: 128,
        sampleRate: 44.1,
        mode: 'STEREO'
    },
    {
        id: 'track-1',
        title: 'CircusP - Goodbye',
        artist: 'CircusP',
        name: 'Goodbye',
        duration: 204, // 3:24
        durationFormatted: '3:24',
        synthStyle: 1,
        file: null,
        custom: false,
        bitrate: 128,
        sampleRate: 44.1,
        mode: 'STEREO'
    },
    {
        id: 'track-2',
        title: 'AmaLee - Siren',
        artist: 'AmaLee',
        name: 'Siren',
        duration: 242, // 4:02
        durationFormatted: '4:02',
        synthStyle: 2,
        file: null,
        custom: false,
        bitrate: 128,
        sampleRate: 44.1,
        mode: 'STEREO'
    },
    {
        id: 'track-3',
        title: 'Crusher-P - Echo',
        artist: 'Crusher-P',
        name: 'Echo',
        duration: 230, // 3:50
        durationFormatted: '3:50',
        synthStyle: 3,
        file: null,
        custom: false,
        bitrate: 128,
        sampleRate: 48.0,
        mode: 'STEREO'
    },
    {
        id: 'track-4',
        title: 'M83 - Midnight City',
        artist: 'M83',
        name: 'Midnight City',
        duration: 243, // 4:03
        durationFormatted: '4:03',
        synthStyle: 4,
        file: null,
        custom: false,
        bitrate: 128,
        sampleRate: 44.1,
        mode: 'STEREO'
    },
    {
        id: 'track-5',
        title: 'Sunnexo - Please Wait',
        artist: 'Sunnexo',
        name: 'Please Wait',
        duration: 255, // 4:15
        durationFormatted: '4:15',
        synthStyle: 5,
        file: null,
        custom: false,
        bitrate: 128,
        sampleRate: 44.1,
        mode: 'STEREO'
    },
    {
        id: 'track-6',
        title: 'Omaru Polka - Persona',
        artist: 'Omaru Polka',
        name: 'Persona',
        duration: 296, // 4:56
        durationFormatted: '4:56',
        synthStyle: 6,
        file: null,
        custom: false,
        bitrate: 128,
        sampleRate: 44.1,
        mode: 'STEREO'
    }
];

export class Playlist {
    /**
     * @param {Array<Object>} [initialTracks] - Optional initial tracks array
     */
    constructor(initialTracks = null) {
        // Deep copy tracks array to allow independent state manipulation
        this.tracks = initialTracks 
            ? initialTracks.map(t => ({ ...t })) 
            : DEFAULT_TRACKS.map(t => ({ ...t }));

        // Default active track is index 3: Crusher-P - Echo
        this.activeIndex = 3;

        // Playback mode state
        this.isShuffle = false;
        this.isRepeat = false;

        // DOM Element references
        this.tableElement = null;
        this.totalTimeElement = null;
        this.trackTimeElement = null;
        this.containerElement = null;

        // Event listener callbacks
        this.listeners = {
            trackchange: [],
            trackplay: [],
            trackadded: [],
            trackremoved: [],
            playlistchange: [],
            shufflechange: [],
            repeatchange: []
        };

        // Bound event handlers for DOM delegation
        this._handleTableClick = this._handleTableClick.bind(this);
        this._handleTableDblClick = this._handleTableDblClick.bind(this);
    }

    /**
     * Connect to DOM elements and render initial track list
     * @param {HTMLElement|string} [tableElement='#playlist-table'] 
     * @param {HTMLElement|string} [totalTimeElement='#pl-total-time'] 
     * @param {HTMLElement|string} [trackTimeElement='#pl-track-time'] 
     * @returns {Playlist}
     */
    init(tableElement = '#playlist-table', totalTimeElement = '#pl-total-time', trackTimeElement = '#pl-track-time') {
        if (typeof tableElement === 'string') {
            this.tableElement = document.querySelector(tableElement);
        } else {
            this.tableElement = tableElement;
        }

        if (typeof totalTimeElement === 'string') {
            this.totalTimeElement = document.querySelector(totalTimeElement);
        } else {
            this.totalTimeElement = totalTimeElement;
        }

        if (typeof trackTimeElement === 'string') {
            this.trackTimeElement = document.querySelector(trackTimeElement);
        } else {
            this.trackTimeElement = trackTimeElement;
        }

        if (this.tableElement) {
            this.containerElement = this.tableElement.closest('.playlist-container');

            // Attach event delegation for single click (select) and double click (play)
            this.tableElement.removeEventListener('click', this._handleTableClick);
            this.tableElement.removeEventListener('dblclick', this._handleTableDblClick);

            this.tableElement.addEventListener('click', this._handleTableClick);
            this.tableElement.addEventListener('dblclick', this._handleTableDblClick);
        }

        this.render();
        return this;
    }

    /**
     * Get the currently active track object
     * @returns {Object|null}
     */
    getActiveTrack() {
        if (this.activeIndex >= 0 && this.activeIndex < this.tracks.length) {
            return this.tracks[this.activeIndex];
        }
        return null;
    }

    /**
     * Get currently active track index
     * @returns {number}
     */
    getActiveIndex() {
        return this.activeIndex;
    }

    /**
     * Get track at specific index
     * @param {number} index 
     * @returns {Object|null}
     */
    getTrack(index) {
        if (index >= 0 && index < this.tracks.length) {
            return this.tracks[index];
        }
        return null;
    }

    /**
     * Get shallow copy of all tracks
     * @returns {Array<Object>}
     */
    getTracks() {
        return [...this.tracks];
    }

    /**
     * Get total count of tracks
     * @returns {number}
     */
    getTrackCount() {
        return this.tracks.length;
    }

    /**
     * Select track by index and update active UI highlight
     * @param {number} index - Index of track to select
     * @param {boolean} [triggerEvent=true] - Whether to fire 'trackchange' event
     * @returns {Object|null} Selected track
     */
    selectTrack(index, triggerEvent = true) {
        if (index < 0 || index >= this.tracks.length) {
            return null;
        }

        this.activeIndex = index;
        const track = this.getActiveTrack();

        // Update DOM row highlight
        this._updateDomActiveState();

        // Update total & track time displays
        this.updateTimeDisplays();

        if (triggerEvent) {
            this.emit('trackchange', {
                track,
                index: this.activeIndex
            });
        }

        return track;
    }

    /**
     * Advance to the next track according to sequential, shuffle, and repeat rules
     * @param {boolean} [autoPlay=false] - Whether to trigger 'trackplay' event
     * @returns {Object|null}
     */
    nextTrack(autoPlay = false) {
        if (this.tracks.length === 0) return null;

        let nextIndex;

        if (this.isShuffle && this.tracks.length > 1) {
            // Pick a random track different from the current one
            do {
                nextIndex = Math.floor(Math.random() * this.tracks.length);
            } while (nextIndex === this.activeIndex);
        } else {
            nextIndex = this.activeIndex + 1;
            if (nextIndex >= this.tracks.length) {
                // Loop back to start (Winamp loops playlist)
                nextIndex = 0;
            }
        }

        const track = this.selectTrack(nextIndex, true);

        if (autoPlay && track) {
            this.emit('trackplay', { track, index: this.activeIndex });
        }

        return track;
    }

    /**
     * Go to the previous track
     * @param {boolean} [autoPlay=false] - Whether to trigger 'trackplay' event
     * @returns {Object|null}
     */
    prevTrack(autoPlay = false) {
        if (this.tracks.length === 0) return null;

        let prevIndex;

        if (this.isShuffle && this.tracks.length > 1) {
            do {
                prevIndex = Math.floor(Math.random() * this.tracks.length);
            } while (prevIndex === this.activeIndex);
        } else {
            prevIndex = this.activeIndex - 1;
            if (prevIndex < 0) {
                prevIndex = this.tracks.length - 1;
            }
        }

        const track = this.selectTrack(prevIndex, true);

        if (autoPlay && track) {
            this.emit('trackplay', { track, index: this.activeIndex });
        }

        return track;
    }

    /**
     * Add a local audio file or custom track object to the playlist
     * @param {File|Blob|Object} fileOrTrack 
     * @param {boolean} [autoSelect=true] - Automatically select the newly added track
     * @returns {Object} Newly created track object
     */
    addTrack(fileOrTrack, autoSelect = true) {
        let newTrack;

        if (fileOrTrack instanceof File || fileOrTrack instanceof Blob) {
            const fileName = fileOrTrack.name || 'Custom Audio Track.mp3';
            const parsed = this.parseFileName(fileName);

            newTrack = {
                id: `custom-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                title: parsed.fullTitle,
                artist: parsed.artist,
                name: parsed.name,
                duration: 0,
                durationFormatted: '0:00',
                synthStyle: null,
                file: fileOrTrack,
                custom: true,
                bitrate: 320,
                sampleRate: 44.1,
                mode: 'STEREO'
            };
        } else if (typeof fileOrTrack === 'object' && fileOrTrack !== null) {
            newTrack = {
                id: fileOrTrack.id || `track-${this.tracks.length}-${Date.now()}`,
                title: fileOrTrack.title || 'Untitled Track',
                artist: fileOrTrack.artist || 'Unknown Artist',
                name: fileOrTrack.name || fileOrTrack.title || 'Untitled Track',
                duration: fileOrTrack.duration || 0,
                durationFormatted: fileOrTrack.durationFormatted || this.formatTime(fileOrTrack.duration || 0),
                synthStyle: fileOrTrack.synthStyle !== undefined ? fileOrTrack.synthStyle : null,
                file: fileOrTrack.file || null,
                custom: fileOrTrack.custom !== undefined ? fileOrTrack.custom : true,
                bitrate: fileOrTrack.bitrate || 128,
                sampleRate: fileOrTrack.sampleRate || 44.1,
                mode: fileOrTrack.mode || 'STEREO'
            };
        } else {
            console.error('Invalid track format supplied to Playlist.addTrack:', fileOrTrack);
            return null;
        }

        this.tracks.push(newTrack);
        const newIndex = this.tracks.length - 1;

        this.render();

        if (autoSelect) {
            this.selectTrack(newIndex, true);
        }

        this.emit('trackadded', { track: newTrack, index: newIndex });
        this.emit('playlistchange', { tracks: this.tracks });

        return newTrack;
    }

    /**
     * Batch add multiple audio files
     * @param {Array<File|Blob>|FileList} fileList 
     * @param {boolean} [autoSelectFirst=true] 
     * @returns {Array<Object>} Added tracks
     */
    addTracks(fileList, autoSelectFirst = true) {
        if (!fileList || fileList.length === 0) return [];

        const addedTracks = [];
        const initialCount = this.tracks.length;

        for (let i = 0; i < fileList.length; i++) {
            const file = fileList[i];
            const parsed = this.parseFileName(file.name || `Track ${initialCount + i + 1}`);

            const newTrack = {
                id: `custom-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 7)}`,
                title: parsed.fullTitle,
                artist: parsed.artist,
                name: parsed.name,
                duration: 0,
                durationFormatted: '0:00',
                synthStyle: null,
                file: file,
                custom: true,
                bitrate: 320,
                sampleRate: 44.1,
                mode: 'STEREO'
            };

            this.tracks.push(newTrack);
            addedTracks.push(newTrack);
        }

        this.render();

        if (autoSelectFirst && addedTracks.length > 0) {
            this.selectTrack(initialCount, true);
        }

        this.emit('playlistchange', { tracks: this.tracks });
        return addedTracks;
    }

    /**
     * Remove track at specified index
     * @param {number} [index] - Track index to remove (defaults to activeIndex)
     * @returns {Object|null} Removed track
     */
    removeTrack(index = undefined) {
        if (this.tracks.length === 0) return null;

        const targetIndex = (typeof index === 'number') ? index : this.activeIndex;
        if (targetIndex < 0 || targetIndex >= this.tracks.length) return null;

        const [removedTrack] = this.tracks.splice(targetIndex, 1);

        // Adjust active index within new bounds
        if (this.tracks.length === 0) {
            this.activeIndex = -1;
        } else if (this.activeIndex >= this.tracks.length) {
            this.activeIndex = this.tracks.length - 1;
        } else if (targetIndex < this.activeIndex) {
            this.activeIndex--;
        }

        this.render();

        if (this.activeIndex >= 0) {
            this.selectTrack(this.activeIndex, true);
        }

        this.emit('trackremoved', { track: removedTrack, index: targetIndex });
        this.emit('playlistchange', { tracks: this.tracks });

        return removedTrack;
    }

    /**
     * Update duration of a track once audio is loaded/decoded
     * @param {number|string} indexOrId 
     * @param {number} durationSeconds 
     */
    updateTrackDuration(indexOrId, durationSeconds) {
        let track = null;
        let index = -1;

        if (typeof indexOrId === 'number') {
            index = indexOrId;
            track = this.tracks[index];
        } else {
            index = this.tracks.findIndex(t => t.id === indexOrId);
            track = this.tracks[index];
        }

        if (!track || durationSeconds <= 0) return;

        track.duration = Math.round(durationSeconds);
        track.durationFormatted = this.formatTime(track.duration);

        // Update DOM element time directly if rendered
        if (this.tableElement) {
            const row = this.tableElement.querySelector(`[data-index="${index}"] .pl-time`);
            if (row) {
                row.textContent = track.durationFormatted;
            }
        }

        this.updateTimeDisplays();
    }

    /**
     * Clear all tracks from the playlist
     */
    clear() {
        this.tracks = [];
        this.activeIndex = -1;
        this.render();
        this.emit('playlistchange', { tracks: this.tracks });
    }

    /**
     * Reset playlist to standard 7 default tracks
     */
    resetToDefaults() {
        this.tracks = DEFAULT_TRACKS.map(t => ({ ...t }));
        this.activeIndex = 3; // Crusher-P - Echo
        this.render();
        this.selectTrack(this.activeIndex, true);
        this.emit('playlistchange', { tracks: this.tracks });
    }

    /**
     * Toggle shuffle mode
     * @param {boolean} [forceState] 
     * @returns {boolean} Updated shuffle state
     */
    toggleShuffle(forceState = undefined) {
        this.isShuffle = (typeof forceState === 'boolean') ? forceState : !this.isShuffle;
        this.emit('shufflechange', this.isShuffle);
        return this.isShuffle;
    }

    /**
     * Toggle repeat mode
     * @param {boolean} [forceState] 
     * @returns {boolean} Updated repeat state
     */
    toggleRepeat(forceState = undefined) {
        this.isRepeat = (typeof forceState === 'boolean') ? forceState : !this.isRepeat;
        this.emit('repeatchange', this.isRepeat);
        return this.isRepeat;
    }

    /**
     * Compute total duration in seconds
     * @returns {number}
     */
    getTotalDuration() {
        return this.tracks.reduce((total, track) => total + (track.duration || 0), 0);
    }

    /**
     * Get formatted total duration string (MM:SS or H:MM:SS)
     * @returns {string}
     */
    getTotalDurationFormatted() {
        return this.formatTime(this.getTotalDuration());
    }

    /**
     * Format seconds into M:SS or H:MM:SS
     * @param {number} seconds 
     * @returns {string}
     */
    formatTime(seconds) {
        if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';

        const totalSecs = Math.floor(seconds);
        const hours = Math.floor(totalSecs / 3600);
        const mins = Math.floor((totalSecs % 3600) / 60);
        const secs = totalSecs % 60;

        const padSecs = secs.toString().padStart(2, '0');

        if (hours > 0) {
            const padMins = mins.toString().padStart(2, '0');
            return `${hours}:${padMins}:${padSecs}`;
        }

        return `${mins}:${padSecs}`;
    }

    /**
     * Parse audio file name into clean artist and track title
     * @param {string} fileName 
     * @returns {{ artist: string, name: string, fullTitle: string }}
     */
    parseFileName(fileName) {
        if (!fileName) return { artist: 'Unknown', name: 'Untitled Track', fullTitle: 'Untitled Track' };

        // Strip file extensions (.mp3, .wav, .ogg, .flac, .m4a, .aac, .wma)
        let clean = fileName.replace(/\.(mp3|wav|ogg|flac|m4a|aac|wma|opus)$/i, '');

        // Replace underscores with spaces
        clean = clean.replace(/_/g, ' ').trim();

        // Check if there is an "Artist - Title" separator
        const separatorMatch = clean.match(/^([^-]+)\s*-\s*(.+)$/);
        if (separatorMatch) {
            const artist = separatorMatch[1].trim();
            const name = separatorMatch[2].trim();
            return {
                artist,
                name,
                fullTitle: `${artist} - ${name}`
            };
        }

        // Check if there is a leading track number (e.g. "01 Title" or "01. Title")
        const trackNumberMatch = clean.match(/^\d+[\.\s\-]+(.+)$/);
        const name = trackNumberMatch ? trackNumberMatch[1].trim() : clean;

        return {
            artist: 'Local File',
            name,
            fullTitle: name
        };
    }

    /**
     * Render the entire playlist table and refresh time displays
     */
    render() {
        if (!this.tableElement) {
            this.tableElement = document.querySelector('#playlist-table');
        }

        if (!this.tableElement) return;

        if (this.tracks.length === 0) {
            this.tableElement.innerHTML = `
                <li class="playlist-empty-msg" style="padding: 8px; color: #666666; text-align: center; font-style: italic;">
                    Playlist is empty. Click + ADD to load audio files.
                </li>
            `;
            this.updateTimeDisplays();
            return;
        }

        const rowsHtml = this.tracks.map((track, index) => {
            const isActive = index === this.activeIndex;
            const activeClass = isActive ? 'active-track' : '';
            const ariaSelected = isActive ? 'true' : 'false';

            return `
                <li class="playlist-item ${activeClass}" data-index="${index}" role="option" aria-selected="${ariaSelected}">
                    <span class="pl-num">${index + 1}.</span>
                    <span class="pl-title" title="${this._escapeHtml(track.title)}">${this._escapeHtml(track.title)}</span>
                    <span class="pl-time">${track.durationFormatted || '0:00'}</span>
                </li>
            `.trim();
        }).join('');

        this.tableElement.innerHTML = rowsHtml;
        this.updateTimeDisplays();
        this._scrollToActive();
    }

    /**
     * Update active CSS class and ARIA attributes in DOM without re-rendering all rows
     * @private
     */
    _updateDomActiveState() {
        if (!this.tableElement) return;

        const items = this.tableElement.querySelectorAll('.playlist-item');
        items.forEach((item) => {
            const itemIndex = parseInt(item.dataset.index, 10);
            if (itemIndex === this.activeIndex) {
                item.classList.add('active-track');
                item.setAttribute('aria-selected', 'true');
            } else {
                item.classList.remove('active-track');
                item.setAttribute('aria-selected', 'false');
            }
        });

        this._scrollToActive();
    }

    /**
     * Smoothly scroll active track into view inside playlist scroll container
     * @private
     */
    _scrollToActive() {
        if (!this.containerElement || this.activeIndex < 0) return;

        const activeRow = this.tableElement.querySelector(`[data-index="${this.activeIndex}"]`);
        if (!activeRow) return;

        const containerTop = this.containerElement.scrollTop;
        const containerBottom = containerTop + this.containerElement.clientHeight;
        const rowTop = activeRow.offsetTop;
        const rowBottom = rowTop + activeRow.offsetHeight;

        if (rowTop < containerTop) {
            this.containerElement.scrollTop = rowTop;
        } else if (rowBottom > containerBottom) {
            this.containerElement.scrollTop = rowBottom - this.containerElement.clientHeight;
        }
    }

    /**
     * Update total playlist time and current active track duration in UI
     */
    updateTimeDisplays() {
        if (!this.totalTimeElement) {
            this.totalTimeElement = document.querySelector('#pl-total-time');
        }
        if (!this.trackTimeElement) {
            this.trackTimeElement = document.querySelector('#pl-track-time');
        }

        if (this.totalTimeElement) {
            this.totalTimeElement.textContent = this.getTotalDurationFormatted();
        }

        if (this.trackTimeElement) {
            const activeTrack = this.getActiveTrack();
            this.trackTimeElement.textContent = activeTrack ? (activeTrack.durationFormatted || '0:00') : '00:00';
        }
    }

    /**
     * Handle single click on playlist table (Selection)
     * @private
     */
    _handleTableClick(event) {
        const item = event.target.closest('.playlist-item');
        if (!item) return;

        const index = parseInt(item.dataset.index, 10);
        if (!isNaN(index)) {
            this.selectTrack(index, true);
        }
    }

    /**
     * Handle double click on playlist table (Select & Play)
     * @private
     */
    _handleTableDblClick(event) {
        const item = event.target.closest('.playlist-item');
        if (!item) return;

        const index = parseInt(item.dataset.index, 10);
        if (!isNaN(index)) {
            const track = this.selectTrack(index, true);
            if (track) {
                this.emit('trackplay', { track, index });
            }
        }
    }

    /**
     * Escape special HTML characters for safety in playlist table
     * @private
     */
    _escapeHtml(str) {
        if (!str) return '';
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    /**
     * Subscribe to playlist events
     * @param {'trackchange'|'trackplay'|'trackadded'|'trackremoved'|'playlistchange'|'shufflechange'|'repeatchange'} event 
     * @param {Function} callback 
     */
    on(event, callback) {
        if (this.listeners[event]) {
            this.listeners[event].push(callback);
        }
    }

    /**
     * Unsubscribe from playlist events
     * @param {string} event 
     * @param {Function} callback 
     */
    off(event, callback) {
        if (this.listeners[event]) {
            this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
        }
    }

    /**
     * Emit event to all registered listeners
     * @param {string} event 
     * @param {*} data 
     */
    emit(event, data) {
        if (this.listeners[event]) {
            this.listeners[event].forEach(callback => {
                try {
                    callback(data);
                } catch (err) {
                    console.error(`Error in Playlist listener for event "${event}":`, err);
                }
            });
        }
    }
}

// Export singleton instance as default and named export
export const playlist = new Playlist();
export default playlist;
