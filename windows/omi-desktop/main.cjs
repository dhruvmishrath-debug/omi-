const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

let hostProcess;
let mainWindow, selectedFolder;
let hostOutput = '';
let hostOrigin = '';
let hostKey = '';
let starting = false;

function companionDirectory() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'companion')
    : path.resolve(__dirname, '..', '..', 'companion');
}

function startHost(workspace = '') {
  if (starting) return;
  starting = true;
  selectedFolder=workspace;
  const companion = companionDirectory();
  const host = path.join(companion, 'host.py');
  if (!fs.existsSync(host)) {
    dialog.showErrorBox('Omi host not found', `Could not find the companion host at:\n${host}`);
    app.quit();
    return;
  }
  const python = process.env.OMI_PYTHON || 'py';
  const args = python === 'py' ? ['-3', host] : [host];
  const hostArgs = [...args, '--port', '0', '--model', process.env.OMI_MODEL || 'llama3.2:3b'];
  if (workspace) hostArgs.push('--workspace', workspace, '--allow-code');
  hostProcess = spawn(python, hostArgs, {
    cwd: companion,
    env: {...process.env, PYTHONUTF8:'1'},
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const capture = chunk => {
    hostOutput = (hostOutput + chunk.toString()).slice(-12000);
    const origin = hostOutput.match(/^Omi host: (http:\/\/127\.0\.0\.1:(\d{1,5}))\r?\n/m);
    const match = hostOutput.match(/^Pairing key: ([A-Za-z0-9_-]{32})\r?\n/m);
    if (origin && +origin[2] > 0 && +origin[2] <= 65535 && match && !hostKey) {
      hostOrigin = origin[1];
      hostKey = match[1];
      hostOutput = '';
      hostProcess.stdout.off('data', capture);
      hostProcess.stdout.resume();
      openWindow();
    }
  };
  hostProcess.stdout.on('data', capture);
  hostProcess.stderr.resume();
  hostProcess.once('error', error => {
    dialog.showErrorBox('Could not start Omi', `Install Python 3 and the companion requirements, then restart Omi.\n\n${error.message}`);
    app.quit();
  });
  hostProcess.once('exit', code => {
    if (!app.isQuitting && code !== 0) dialog.showErrorBox('Omi host stopped', `Host exited with code ${code}.`);
    if (!app.isQuitting) app.quit();
  });
  const timeout = setTimeout(() => {
    if (!hostKey && !app.isQuitting) {
      dialog.showErrorBox('Omi could not start', `The local host did not become ready. Check Python 3 and Ollama.`);
      app.quit();
    }
  }, 15000);
  timeout.unref();
}

function openWindow() {
  if (mainWindow || !hostKey) return;
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 760,
    minHeight: 560,
    backgroundColor: '#17191f',
    title: 'Omi',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
  });
  mainWindow.webContents.on('did-finish-load',()=>{
    if(mainWindow && new URL(mainWindow.webContents.getURL()).origin===hostOrigin)
      mainWindow.webContents.send('omi:connect',hostKey);
  });
  mainWindow.loadURL(`${hostOrigin}/`).catch(() => {
    if (!app.isQuitting) dialog.showErrorBox('Connection failed', 'Restart Omi to reconnect to its local host.');
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  require('./desktop.cjs').register(require('electron'),()=>mainWindow,()=>hostOrigin,()=>selectedFolder);
  if(process.argv?.includes("--chat-only"))return startHost();
  const choice = await dialog.showMessageBox({
    type: 'info',
    title: 'Set up Omi workspace',
    message: 'Choose a project folder to enable Plan and Code modes.',
    detail: 'Omi can read that folder in Plan mode and edit files there in Code mode. Cancel to use chat only.',
    buttons: ['Choose folder', 'Chat only'],
    defaultId: 0,
    cancelId: 1,
  });
  if (choice.response === 0) {
    const selected = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    startHost(selected.canceled ? '' : selected.filePaths[0]);
  } else startHost();
});
app.on('before-quit', () => {
  app.isQuitting = true;
  hostProcess?.kill();
});
app.on('window-all-closed', () => app.quit());
