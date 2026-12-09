const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  shell,
  Tray,
  Menu,
  nativeImage,
  Notification,
  globalShortcut
} = require('electron');
const path = require('path');
const fs = require('fs');

const store = require('./store');
const sysinfo = require('./sysinfo');
const files = require('./files');
const { FullscreenWatcher } = require('./fullscreen');

const WIDTH = 780;
const HEIGHT = 460;

let win = null;
let tray = null;
let watcher = null;
let quitting = false;
let hiddenByUser = false;
let fullscreenNow = false;

const argv = process.argv.slice(1);
const arg = (name) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : null;
};

const capturePath = arg('capture');
const captureView = arg('view') || 'home';
const captureAt = Math.max(120, Number(arg('at')) || 2200);

if (capturePath) app.disableHardwareAcceleration();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      win.showInactive();
      win.webContents.send('drift:wake');
    }
  });
}

app.setAppUserModelId('com.drift.island');

function place() {
  if (!win || win.isDestroyed()) return;
  const display = screen.getPrimaryDisplay();
  const wa = display.workArea;
  win.setBounds({
    x: Math.round(wa.x + (wa.width - WIDTH) / 2),
    y: Math.round(wa.y + 4),
    width: WIDTH,
    height: HEIGHT
  });
}

function applyOverFullscreen() {
  const settings = store.get();
  if (!win) return;
  win.setAlwaysOnTop(true, settings.overFullscreen ? 'screen-saver' : 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: settings.overFullscreen });
}

function syncWatcher() {
  const settings = store.get();
  if (!watcher) return;
  if (settings.overFullscreen || capturePath) {
    watcher.stop();
  } else {
    watcher.start();
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function runHoverTest() {
  const dir = app.getPath('temp');
  await wait(1600);
  win.webContents.sendInputEvent({ type: 'mouseMove', x: 390, y: 28 });
  await wait(1000);
  const openClass = await win.webContents.executeJavaScript(`document.getElementById('island').className`);
  const shot = await win.webContents.capturePage();
  fs.writeFileSync(dir + 'hover-open.png', shot.toPNG());
  win.webContents.sendInputEvent({ type: 'mouseMove', x: 20, y: 430 });
  await wait(4200);
  const closedClass = await win.webContents.executeJavaScript(`document.getElementById('island').className`);
  const shot2 = await win.webContents.capturePage();
  fs.writeFileSync(dir + 'hover-closed.png', shot2.toPNG());
  console.log('HOVER TEST open=' + openClass + ' | closed=' + closedClass);
  quitting = true;
  app.quit();
}

async function runOnboardTest() {
  const dir = app.getPath('temp');
  await wait(1700);
  await win.webContents.executeJavaScript(`document.getElementById('nameInput').focus()`);
  win.webContents.insertText('Alex');
  await wait(250);
  const typed = await win.webContents.executeJavaScript(`document.getElementById('nameInput').value`);
  await win.webContents.executeJavaScript(`
    const el = document.getElementById('nameInput');
    if (!el.value) el.value = 'Alex';
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  `);
  await wait(1400);
  const shot = await win.webContents.capturePage();
  fs.writeFileSync(dir + 'onboard-done.png', shot.toPNG());
  const info = await win.webContents.executeJavaScript(`JSON.stringify({
    typed: ${JSON.stringify(typed)},
    greet: document.getElementById('greetName').textContent,
    hello: document.getElementById('greetHello').textContent,
    overlay: document.getElementById('onboard').className,
    island: document.getElementById('island').className
  })`);
  console.log('ONBOARD TEST ' + info);
  await wait(600);
  quitting = true;
  app.quit();
}

function createWindow() {
  win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    focusable: true,
    alwaysOnTop: true,
    title: 'Drift',
    icon: path.join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  });

  applyOverFullscreen();
  place();

  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile(path.join(__dirname, '../renderer/index.html'), {
    query: capturePath ? { capture: '1', view: captureView } : {}
  });

  win.once('ready-to-show', () => {
    if (capturePath) {
      win.show();
    } else {
      win.showInactive();
    }
    if (arg('test') === 'hover') runHoverTest();
    if (arg('test') === 'onboard') runOnboardTest();
    if (capturePath) {
      win.webContents.send('drift:capture', captureView);
      setTimeout(async () => {
        try {
          if (arg('debug')) {
            const dbg = await win.webContents.executeJavaScript(`JSON.stringify({
              cls: document.getElementById('island').className,
              w: getComputedStyle(document.getElementById('island')).width,
              h: getComputedStyle(document.getElementById('island')).height,
              err: window.__lastError || null
            })`);
            console.log('renderer state:', dbg);
          }
          const image = await win.webContents.capturePage();
          fs.mkdirSync(path.dirname(capturePath), { recursive: true });
          fs.writeFileSync(capturePath, image.toPNG());
          console.log('captured', capturePath);
        } catch (err) {
          console.error('capture failed', err);
        }
        quitting = true;
        app.quit();
      }, captureAt);
    }
  });

  win.on('blur', () => {
    if (win && !win.isDestroyed()) win.webContents.send('drift:blur');
  });

  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  screen.on('display-metrics-changed', place);
  screen.on('display-added', place);
  screen.on('display-removed', place);

  watcher = new FullscreenWatcher((isFullscreen) => {
    fullscreenNow = isFullscreen;
    if (!win || win.isDestroyed()) return;
    if (isFullscreen) {
      if (!store.get().overFullscreen) win.hide();
    } else if (!hiddenByUser) {
      win.showInactive();
    }
  });
  syncWatcher();
}

function buildTray() {
  const iconPath = path.join(__dirname, '../../build/tray.png');
  let icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) icon = nativeImage.createEmpty();

  tray = new Tray(icon);
  tray.setToolTip('Drift');
  refreshTray();

  tray.on('click', () => {
    if (!win) return;
    hiddenByUser = false;
    win.showInactive();
    win.webContents.send('drift:toggle-open');
  });
}

function refreshTray() {
  if (!tray) return;
  const settings = store.get();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Open Drift',
        click: () => {
          hiddenByUser = false;
          if (win) {
            win.showInactive();
            win.webContents.send('drift:toggle-open');
          }
        }
      },
      {
        label: 'Search files',
        accelerator: 'Ctrl+Alt+F',
        click: () => {
          if (!win) return;
          win.showInactive();
          win.webContents.send('drift:open-view', 'files');
        }
      },
      { type: 'separator' },
      {
        label: 'Show over fullscreen apps',
        type: 'checkbox',
        checked: settings.overFullscreen,
        click: (item) => {
          store.set({ overFullscreen: item.checked });
          applyOverFullscreen();
          syncWatcher();
          if (win) win.webContents.send('drift:settings', store.get());
        }
      },
      {
        label: 'Launch at login',
        type: 'checkbox',
        checked: settings.launchAtLogin,
        click: (item) => {
          store.set({ launchAtLogin: item.checked });
          setLoginItem(item.checked);
          if (win) win.webContents.send('drift:settings', store.get());
        }
      },
      { type: 'separator' },
      { label: 'Hide island', click: () => { hiddenByUser = true; if (win) win.hide(); } },
      { label: 'Quit Drift', click: () => { quitting = true; app.quit(); } }
    ])
  );
}

function setLoginItem(enabled) {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: process.execPath,
      args: ['--autostart']
    });
  } catch {}
}

function wireIpc() {
  ipcMain.handle('app:init', () => ({
    settings: store.get(),
    version: app.getVersion(),
    platform: process.platform,
    electron: process.versions.electron
  }));

  ipcMain.handle('settings:set', (_e, patch) => {
    const next = store.set(patch || {});
    if ('overFullscreen' in (patch || {})) {
      applyOverFullscreen();
      syncWatcher();
    }
    if ('launchAtLogin' in (patch || {})) setLoginItem(!!next.launchAtLogin);
    refreshTray();
    return next;
  });

  ipcMain.on('win:interactive', (_e, active) => {
    if (!win || win.isDestroyed()) return;
    win.setIgnoreMouseEvents(!active, { forward: true });
  });

  ipcMain.on('win:focus', () => {
    if (!win || win.isDestroyed()) return;
    win.show();
    win.focus();
  });

  ipcMain.on('win:blur', () => {
    if (!win || win.isDestroyed()) return;
    win.blur();
  });

  ipcMain.on('win:hide', () => {
    hiddenByUser = true;
    if (win && !win.isDestroyed()) win.hide();
  });

  ipcMain.on('win:quit', () => {
    quitting = true;
    app.quit();
  });

  ipcMain.handle('win:cursor', () => {
    if (!win || win.isDestroyed()) return { point: { x: 0, y: 0 }, bounds: { x: 0, y: 0 } };
    return { point: screen.getCursorScreenPoint(), bounds: win.getBounds() };
  });

  ipcMain.handle('files:search', async (_e, q) => files.search(q));
  ipcMain.handle('files:open', async (_e, target) => {
    const res = await shell.openPath(target);
    return { ok: !res, error: res };
  });

  ipcMain.handle('files:reveal', (_e, target) => {
    shell.showItemInFolder(target);
    return { ok: true };
  });

  ipcMain.handle('files:explorer', () => {
    files.openExplorer();
    return { ok: true };
  });

  ipcMain.handle('files:downloads', () => {
    files.openDownloads();
    return { ok: true };
  });

  ipcMain.handle('app:open-external', (_e, url) => {
    if (/^https?:\/\//i.test(String(url))) shell.openExternal(String(url));
    return { ok: true };
  });

  ipcMain.on('app:notify', (_e, payload) => {
    const { title = 'Drift', body = '' } = payload || {};
    if (Notification.isSupported()) new Notification({ title, body, icon: path.join(__dirname, '../../build/icon.png') }).show();
  });

  let listener = null;
  ipcMain.on('sys:start', (e) => {
    listener = (data) => {
      if (!e.sender.isDestroyed()) e.sender.send('sys:tick', data);
    };
    sysinfo.start(listener);
  });

  ipcMain.on('sys:stop', () => {
    if (listener) sysinfo.stop(listener);
    listener = null;
  });

  ipcMain.handle('sys:once', async () => {
    await sysinfo.sample();
    return true;
  });
}

app.whenReady().then(() => {
  wireIpc();
  createWindow();
  buildTray();

  if (!capturePath) {
    globalShortcut.register('CommandOrControl+Alt+D', () => {
      if (!win) return;
      hiddenByUser = false;
      win.showInactive();
      win.webContents.send('drift:toggle-open');
    });
    globalShortcut.register('CommandOrControl+Alt+F', () => {
      if (!win) return;
      win.showInactive();
      win.webContents.send('drift:open-view', 'files');
    });
  }

  app.on('activate', () => {
    if (!win) createWindow();
  });
});

app.on('window-all-closed', (e) => {
  e.preventDefault?.();
});

app.on('before-quit', () => {
  quitting = true;
  if (watcher) watcher.stop();
  globalShortcut.unregisterAll();
});

process.on('uncaughtException', (err) => {
  console.error('[drift]', err);
});
