const { contextBridge, ipcRenderer } = require('electron');

// Expose safe, isolated Electron API to renderer process
contextBridge.exposeInMainWorld('electronAPI', {
    isElectron: true,
    platform: process.platform,

    // File open dialog & reader
    openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
    readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),

    // Window controls
    minimizeWindow: () => ipcRenderer.invoke('minimize-window'),
    closeWindow: () => ipcRenderer.invoke('close-window'),
    setAlwaysOnTop: (flag) => ipcRenderer.invoke('set-always-on-top', flag),

    // Media Keys / Global shortcuts listener
    onMediaKey: (callback) => {
        if (typeof callback !== 'function') return;
        const subscription = (_event, action) => callback(action);
        ipcRenderer.on('media-key-action', subscription);
        // Return unsubscribe function
        return () => {
            ipcRenderer.removeListener('media-key-action', subscription);
        };
    },

    // Playback status reporter
    sendPlaybackStatus: (status) => ipcRenderer.send('playback-status', status)
});
