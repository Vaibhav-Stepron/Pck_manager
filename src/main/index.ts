import { BrowserWindow, app, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import { EVENT } from '@shared/ipc'
import { broadcast, registerIpcHandlers } from './ipc'
import { initEnvironment } from './services/env'
import { detectManagers } from './services/package-managers'
import { killAllTasks, setTaskEmitter } from './services/process-manager'
import { getSettings, initSettings, onSettingsChanged } from './services/settings-store'

/** Background colours matched to the renderer's surface tokens, to avoid a flash on launch. */
const SURFACE = { dark: '#0b0f19', light: '#f7f8fb' }

let mainWindow: BrowserWindow | null = null

function resolveBackground(): string {
  const { theme } = getSettings()
  if (theme === 'system') return nativeTheme.shouldUseDarkColors ? SURFACE.dark : SURFACE.light
  return theme === 'light' ? SURFACE.light : SURFACE.dark
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 860,
    minHeight: 620,
    show: false,
    backgroundColor: resolveBackground(),
    // The app draws its own title bar so the sidebar can run the full height.
    // macOS keeps its traffic lights (inset); other platforms get our buttons.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 18 } }
      : { frame: false }),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      // Spell-check on a package manager is noise.
      spellcheck: false
    }
  })

  window.on('ready-to-show', () => window.show())

  // Anything that would open a new window goes to the user's browser instead.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // Block in-page navigation away from our own renderer.
  window.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    const isOwn = devUrl ? url.startsWith(devUrl) : url.startsWith('file://')
    if (!isOwn) {
      event.preventDefault()
      if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    }
  })

  const pushWindowState = (): void => {
    if (window.isDestroyed()) return
    broadcast(EVENT.windowStateChanged, {
      maximized: window.isMaximized(),
      fullscreen: window.isFullScreen(),
      focused: window.isFocused(),
      platform: process.platform
    })
  }

  // Listed individually rather than looped: the overloads on `BrowserWindow.on`
  // are per-event-name, so a union of names doesn't resolve.
  window.on('maximize', pushWindowState)
  window.on('unmaximize', pushWindowState)
  window.on('enter-full-screen', pushWindowState)
  window.on('leave-full-screen', pushWindowState)
  window.on('focus', pushWindowState)
  window.on('blur', pushWindowState)

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}

/* ------------------------------------------------------------------ *
 * Lifecycle
 * ------------------------------------------------------------------ */

// One window is the whole app; a second instance should just focus the first.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  void app.whenReady().then(async () => {
    electronApp.setAppUserModelId('dev.pkgpilot.app')

    initSettings()

    // Resolve the login-shell PATH before anything tries to spawn a manager,
    // otherwise a GUI launch can't find pnpm/bun at all.
    await initEnvironment()

    app.on('browser-window-created', (_event, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    // Route task events from the process manager to the renderer.
    setTaskEmitter({
      created: (task) => broadcast(EVENT.taskCreated, { task }),
      log: (event) => broadcast(EVENT.taskLog, event),
      update: (event) => broadcast(EVENT.taskUpdate, event),
      exit: (event) => broadcast(EVENT.taskExit, event)
    })

    onSettingsChanged((settings) => {
      broadcast(EVENT.settingsChanged, { settings })
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setBackgroundColor(resolveBackground())
      }
    })

    nativeTheme.on('updated', () => {
      if (getSettings().theme !== 'system') return
      broadcast(EVENT.settingsChanged, { settings: getSettings() })
      mainWindow?.setBackgroundColor(resolveBackground())
    })

    registerIpcHandlers(() => mainWindow)

    mainWindow = createWindow()

    // Warm the manager cache so the first render already knows what's installed.
    void detectManagers(true)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  // Never leave a half-finished install running without a UI attached to it.
  app.on('will-quit', () => {
    killAllTasks()
  })
}
