const { app, BrowserWindow, ipcMain, dialog, Menu, Tray, globalShortcut, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let tray = null;

/**
 * Generate a retro Winamp Lightning Bolt 16x16 icon for System Tray
 */
function createTrayIcon() {
    const width = 16;
    const height = 16;
    const buffer = Buffer.alloc(width * height * 4);

    // Pixel matrix representation (16x16):
    // 0: transparent, 1: dark border, 2: amber lightning, 3: bright electric yellow core
    const pattern = [
        [0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,1,2,2,1,0,0,0,0,0,0],
        [0,0,0,0,0,1,2,3,2,1,0,0,0,0,0,0],
        [0,0,0,0,1,2,3,3,2,1,0,0,0,0,0,0],
        [0,0,0,1,2,3,3,2,1,0,0,0,0,0,0,0],
        [0,0,1,2,3,3,2,1,0,0,0,0,0,0,0,0],
        [0,1,2,3,3,3,3,3,3,3,3,1,0,0,0,0],
        [0,0,1,1,1,3,3,3,3,3,1,0,0,0,0,0],
        [0,0,0,0,0,1,2,3,3,1,0,0,0,0,0,0],
        [0,0,0,0,1,2,3,3,2,1,0,0,0,0,0,0],
        [0,0,0,0,1,2,3,3,1,0,0,0,0,0,0,0],
        [0,0,0,0,0,1,2,3,1,0,0,0,0,0,0,0],
        [0,0,0,0,0,1,2,2,1,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,1,2,1,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
    ];

    const colors = {
        0: [0, 0, 0, 0],         // Transparent
        1: [20, 20, 30, 255],     // Dark border
        2: [255, 170, 0, 255],    // Amber lightning
        3: [255, 255, 80, 255]    // Bright yellow core
    };

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const val = pattern[y][x];
            const [r, g, b, a] = colors[val] || [0, 0, 0, 0];
            const offset = (y * width + x) * 4;
            buffer[offset] = r;
            buffer[offset + 1] = g;
            buffer[offset + 2] = b;
            buffer[offset + 3] = a;
        }
    }

    return nativeImage.createFromBuffer(buffer, { width, height });
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 320,
        height: 600,
        minWidth: 275,
        minHeight: 116,
        frame: false,
        resizable: true,
        transparent: false,
        backgroundColor: '#181828',
        icon: path.join(__dirname, 'Icon.png'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false
        }
    });

    // Remove default menu bar
    Menu.setApplicationMenu(null);

    // Load main application HTML
    mainWindow.loadFile('index.html');

    // Register Global Media Key Shortcuts
    registerMediaShortcuts();

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

function createSystemTray() {
    const icon = createTrayIcon();
    tray = new Tray(icon);
    tray.setToolTip('Winamp 2.x - Desktop Audio Player');

    const toggleWindowVisibility = () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isVisible()) {
            mainWindow.hide();
        } else {
            mainWindow.show();
            mainWindow.focus();
        }
    };

    const sendMediaAction = (action) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('media-key-action', action);
        }
    };

    const contextMenu = Menu.buildFromTemplate([
        {
            label: 'Play / Pause',
            click: () => sendMediaAction('play-pause')
        },
        {
            label: 'Next Track',
            click: () => sendMediaAction('next')
        },
        {
            label: 'Previous Track',
            click: () => sendMediaAction('prev')
        },
        { type: 'separator' },
        {
            label: 'Show / Hide Winamp',
            click: () => toggleWindowVisibility()
        },
        { type: 'separator' },
        {
            label: 'Exit',
            click: () => app.quit()
        }
    ]);

    tray.setContextMenu(contextMenu);

    // Double-click tray icon toggles window visibility
    tray.on('double-click', () => {
        toggleWindowVisibility();
    });

    // Single click also focuses / toggles window
    tray.on('click', () => {
        toggleWindowVisibility();
    });
}

function registerMediaShortcuts() {
    try {
        globalShortcut.register('MediaPlayPause', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('media-key-action', 'play-pause');
            }
        });

        globalShortcut.register('MediaNextTrack', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('media-key-action', 'next');
            }
        });

        globalShortcut.register('MediaPreviousTrack', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('media-key-action', 'prev');
            }
        });

        globalShortcut.register('MediaStop', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('media-key-action', 'stop');
            }
        });
    } catch (err) {
        console.warn('Failed to register global media shortcuts:', err);
    }
}

// IPC Handlers
ipcMain.handle('open-file-dialog', async () => {
    if (!mainWindow) return [];

    const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Open Audio Files',
        properties: ['openFile', 'multiSelections'],
        filters: [
            { name: 'Audio Files', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm3u', 'aac', 'm4a', 'wma'] },
            { name: 'Playlists (*.m3u)', extensions: ['m3u'] },
            { name: 'All Files', extensions: ['*'] }
        ]
    });

    if (result.canceled || !result.filePaths) {
        return [];
    }

    return result.filePaths;
});

ipcMain.handle('read-file', async (_event, filePath) => {
    try {
        const buffer = await fs.promises.readFile(filePath);
        return {
            name: path.basename(filePath),
            buffer: buffer
        };
    } catch (err) {
        console.error('Failed to read file:', filePath, err);
        return null;
    }
});

ipcMain.handle('minimize-window', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.minimize();
        return true;
    }
    return false;
});

ipcMain.handle('close-window', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.close();
        return true;
    }
    return false;
});

ipcMain.handle('set-always-on-top', (_event, flag) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(!!flag);
        return true;
    }
    return false;
});

ipcMain.on('playback-status', (_event, status) => {
    if (mainWindow && !mainWindow.isDestroyed() && status && status.title) {
        mainWindow.setTitle(`Winamp - ${status.title}`);
    }
});

// App Lifecycle
app.whenReady().then(() => {
    createWindow();
    createSystemTray();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (tray && !tray.isDestroyed()) {
        tray.destroy();
        tray = null;
    }
});
