'use strict';

const { app, BrowserWindow, ipcMain, session, WebContentsView } = require('electron');
const { createHash } = require('node:crypto');
const { readFileSync, renameSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { isGatewayUrl, normalizeOrigin } = require('./origin.cjs');

const UI_PATH = join(__dirname, 'index.html');
const UI_URL = pathToFileURL(UI_PATH).href;
const TOOLBAR_HEIGHT = 52;
const LOAD_TIMEOUT_MS = 30_000;

const securePreferences = {
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webviewTag: false,
  devTools: false,
};

function readOrigin(configPath) {
  try {
    return normalizeOrigin(JSON.parse(readFileSync(configPath, 'utf8')).origin);
  } catch {
    return null;
  }
}

const restrictedSessions = new WeakSet();

function gatewaySession(origin) {
  const hash = createHash('sha256').update(origin).digest('hex');
  const gateway = session.fromPartition('persist:gateway-' + hash);
  if (!restrictedSessions.has(gateway)) {
    gateway.setPermissionCheckHandler(() => false);
    gateway.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
    gateway.setDevicePermissionHandler(() => false);
    gateway.on('will-download', event => event.preventDefault());
    restrictedSessions.add(gateway);
  }
  return gateway;
}

function createWindow() {
  const configPath = join(app.getPath('userData'), 'gateway.json');
  let origin = readOrigin(configPath);
  let mode = origin ? 'loading' : 'setup';
  let editing = false;
  let error = '';
  let remote = null;
  let loadTimer;

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 480,
    minHeight: 420,
    title: 'Remote Me',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { ...securePreferences, preload: join(__dirname, 'preload.cjs') },
  });
  const local = win.webContents;
  win.removeMenu();
  win.once('ready-to-show', () => win.show());
  local.setWindowOpenHandler(() => ({ action: 'deny' }));
  local.on('will-frame-navigate', event => event.preventDefault());
  local.on('will-redirect', event => event.preventDefault());

  function state() {
    return { origin, mode, editing, error };
  }

  function publish() {
    remote?.setVisible(mode === 'connected' && !editing);
    local.send('gateway:state', state());
  }

  function layout() {
    if (!remote) return;
    const [width, height] = win.getContentSize();
    remote.setBounds({ x: 0, y: TOOLBAR_HEIGHT, width, height: height - TOOLBAR_HEIGHT });
  }

  function closeGateway() {
    clearTimeout(loadTimer);
    if (!remote) return;
    const view = remote;
    remote = null;
    win.contentView.removeChildView(view);
    view.webContents.close();
  }

  function reportFailure(view, message) {
    if (remote !== view || mode === 'failed') return;
    clearTimeout(loadTimer);
    error = message;
    mode = 'failed';
    publish();
  }

  function connect() {
    closeGateway();
    const allowedOrigin = origin;
    const view = new WebContentsView({
      webPreferences: { ...securePreferences, session: gatewaySession(allowedOrigin) },
    });
    const contents = view.webContents;
    remote = view;
    mode = 'loading';
    editing = false;
    error = '';
    view.setVisible(false);
    win.contentView.addChildView(view);
    layout();
    publish();

    function guardNavigation(event) {
      if (!event.isMainFrame || isGatewayUrl(event.url, allowedOrigin)) return;
      event.preventDefault();
      if (mode === 'loading') {
        reportFailure(view, 'Шлюз перенаправил на другой адрес.');
      }
    }

    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-frame-navigate', guardNavigation);
    contents.on('will-redirect', guardNavigation);
    contents.on('did-navigate', (_event, _url, status) => {
      if (status >= 400) reportFailure(view, 'Шлюз вернул ошибку HTTP ' + status + '.');
    });
    contents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      reportFailure(view, 'Ошибка загрузки (' + description + ').');
    });
    contents.on('render-process-gone', () => {
      reportFailure(view, 'Страница шлюза закрылась.');
    });
    loadTimer = setTimeout(() => {
      reportFailure(view, 'Шлюз не ответил вовремя.');
      contents.stop();
    }, LOAD_TIMEOUT_MS);

    contents.loadURL(allowedOrigin).then(() => {
      if (remote !== view || mode !== 'loading') return;
      clearTimeout(loadTimer);
      mode = 'connected';
      publish();
      if (!editing) contents.focus();
    }).catch(() => {
      reportFailure(view, 'Не удалось открыть шлюз.');
    });
  }

  function handle(channel, action) {
    ipcMain.handle(channel, (event, ...args) => {
      if (event.sender !== local || event.senderFrame !== local.mainFrame ||
          event.senderFrame.url !== UI_URL) {
        throw new Error('Untrusted IPC sender');
      }
      return action(...args);
    });
  }

  handle('gateway:get', state);
  handle('gateway:edit', () => {
    editing = true;
    publish();
  });
  handle('gateway:cancel', () => {
    editing = false;
    publish();
    if (mode === 'connected') remote.webContents.focus();
  });
  handle('gateway:save', value => {
    const next = normalizeOrigin(value);
    if (!next) return 'Введите HTTPS-адрес шлюза без пути, например https://pc.example.net.';
    if (next === origin && (mode === 'connected' || mode === 'loading')) {
      editing = false;
      publish();
      if (mode === 'connected') remote.webContents.focus();
      return null;
    }
    try {
      writeFileSync(configPath + '.tmp', JSON.stringify({ origin: next }), 'utf8');
      renameSync(configPath + '.tmp', configPath);
    } catch {
      return 'Не удалось сохранить адрес шлюза.';
    }
    origin = next;
    connect();
    return null;
  });
  handle('gateway:retry', () => {
    if (origin && mode === 'failed') connect();
  });

  win.on('resize', layout);
  win.on('close', closeGateway);
  win.loadFile(UI_PATH).then(() => {
    if (origin && !remote && !win.isDestroyed()) connect();
  }).catch(error => {
    console.error(error);
    app.exit(1);
  });
  return win;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win;
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    win = createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
