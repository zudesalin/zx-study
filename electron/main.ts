import { app, BrowserWindow, ipcMain, protocol, session, shell } from 'electron'
import { join } from 'node:path'
import { closeDb, initDb } from './db/connection'
import { registerIpcHandlers } from './ipc'
import { runtimeConfig } from './config'
import { initPlatform } from './platform'
import { setPrintService } from './print/registry'
import { electronPrintService } from './print/service'
import { setVideoTransferService } from './video/transfer'
import { createElectronVideoTransferService } from './video/transfer.electron'
import { handleVideoProtocolRequest } from './video/protocol'

const APP_ID = 'com.zhengxian.study'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'zxvideo',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true
    }
  }
])

function appIcon(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'build', 'icon.png')
}

function registerWindowControls(): void {
  ipcMain.on('window:minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })
  ipcMain.on('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  ipcMain.on('window:close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    frame: false,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    title: '正贤学习平台',
    icon: appIcon(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  })

  const notifyMaximize = (): void => {
    window.webContents.send('window:maximize-change', window.isMaximized())
  }
  window.on('maximize', notifyMaximize)
  window.on('unmaximize', notifyMaximize)

  window.once('ready-to-show', () => window.show())

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devServerUrl = runtimeConfig.rendererUrl
  if (devServerUrl) {
    void window.loadURL(devServerUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}

app.setAppUserModelId(APP_ID)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

app.whenReady().then(() => {
  const dataDir = (process.env.STUDY_DATA_DIR ?? '').trim() || app.getPath('userData')
  initPlatform({
    userDataDir: dataDir,
    resourcesDir: app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'build'),
    appRootDir: app.getAppPath()
  })
  setPrintService(electronPrintService)
  setVideoTransferService(createElectronVideoTransferService())
  initDb()
  protocol.handle('zxvideo', (request) => handleVideoProtocolRequest(request))
  registerIpcHandlers((channel, handler) => {
    ipcMain.handle(channel, (_event, payload) =>
      handler((payload ?? {}) as Record<string, unknown>)
    )
  })
  registerWindowControls()
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(permission === 'media')
  })
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => permission === 'media')
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  closeDb()
  if (process.platform !== 'darwin') app.quit()
})
