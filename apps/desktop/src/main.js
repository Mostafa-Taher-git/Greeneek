import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  shell,
  Tray,
} from 'electron'
import { clearStaleGnkAuthCookies } from './cookies.js'
import {
  clearBootFailures,
  recordBootFailure,
  SAFE_MODE_FAILURE_THRESHOLD,
} from './boot-health.js'
import { registerDesktopBridge } from './desktop-bridge.js'
import { startGnkService } from './gnk-service.js'
import {
  gnkLogPath,
  launchRootDir,
  resolveDesktopGnkHome,
  webProfileDir,
} from './paths.js'
import { rendererCrashAction } from './renderer-recovery.js'
import { secureWindow } from './security.js'
import { ensurePinnedStore } from './store-pin.js'
import {
  describeMissingInterface,
  diagnosticReport,
  interfaceFailureScript,
  rendererDiagnostic,
  waitForInterface,
} from './interface-watch.js'
import { PATCH_CHANNEL_URL, PATCH_PUBLIC_KEY } from './patch-key.js'
import { createPatchManager } from './patch-runtime.js'
import { createUpdateManager, resolveAutoUpdater } from './updater.js'
import { createTrayMenuTemplate, shouldHideWindowOnClose } from './window-lifecycle.js'
import { createWindowOptions } from './window-options.js'
import { applyFramelessTitleBar, syncFramelessMaximizeIcon } from './frameless-titlebar.js'

/**
 * Greeneek Desktop main process: single-instance window, tray, and the gnk
 * child lifecycle. Boot order: lock → data dirs → store pin (best-effort,
 * the profile may not exist yet) → tray → window+splash → security → service
 * → cookies → token URL → store pin again → update manager.
 */

const APP_NAME = 'Greeneek'
const STARTUP_PAGE = fileURLToPath(new URL('./startup.html', import.meta.url))
const PRELOAD_SCRIPT = fileURLToPath(new URL('./preload.cjs', import.meta.url))
const TRAY_ICON = fileURLToPath(new URL('../assets/tray.png', import.meta.url))

app.setName(APP_NAME)

// Dev builds keep their data apart from packaged runs.
if (!app.isPackaged) {
  app.setPath('userData', `${app.getPath('userData')}-dev`)
}

let mainWindow
let tray
let trayAvailable = false
let isQuitting = false
let service
let serviceUrl
let updateManager
let patchManager
/** Renderer diagnostics collected for the interface failure report. */
const rendererDiagnostics = []
// Timestamps of automatic retries in the current recovery window.
const rendererReloads = []

async function showMainWindow() {
  if (!mainWindow) {
    await createWindow()
    if (serviceUrl) await mainWindow?.loadURL(serviceUrl)
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function refreshTrayMenu() {
  if (!tray) return
  tray.setContextMenu(Menu.buildFromTemplate(createTrayMenuTemplate({
    locale: app.getLocale(),
    showWindow: () => void showMainWindow(),
    checkPatches: patchManager?.enabled === true
      ? () => { void patchManager.check() }
      : undefined,
    revertPatches: patchManager?.enabled === true
      ? () => { void patchManager.revert() }
      : undefined,
    quit: () => {
      isQuitting = true
      app.quit()
    },
  })))
}

function createWindow() {
  const frameless = process.platform === 'win32' || process.platform === 'linux'
  if (frameless) Menu.setApplicationMenu(null)

  mainWindow = new BrowserWindow(createWindowOptions(process.platform, nativeTheme.shouldUseDarkColors, PRELOAD_SCRIPT))

  if (frameless) {
    mainWindow.setMenu(null)
    mainWindow.setMenuBarVisibility(false)
  }

  secureWindow(mainWindow.webContents, shell)

  mainWindow.webContents.on('did-finish-load', () => {
    if (frameless) void applyFramelessTitleBar(mainWindow.webContents)
  })
  // The renderer is the only place that knows why the interface stayed blank.
  // Its console output and its crashes are recorded in the same log the
  // service writes, so the next blank window explains itself.
  mainWindow.webContents.on('console-message', (event) => {
    const diagnostic = rendererDiagnostic(event)
    if (diagnostic === undefined) return
    rendererDiagnostics.push(diagnostic)
    if (diagnostic.level !== 'error' && diagnostic.level !== 'warning') return
    console.warn(`[renderer] ${diagnostic.level}: ${diagnostic.message}`)
  })
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    rendererDiagnostics.push({ level: 'error', message: `renderer gone: ${details.reason}` })
    console.error(`[renderer] render process gone: ${details.reason}`)
    if (isQuitting) return
    const action = rendererCrashAction({ reloads: rendererReloads, reason: details.reason })
    const win = mainWindow
    if (win === undefined || win.isDestroyed()) return
    if (action === 'reload') {
      setTimeout(() => {
        if (!isQuitting && !win.isDestroyed()) win.reload()
      }, 250).unref?.()
      return
    }
    if (action === 'none') return
    void dialog.showMessageBox({
      type: 'error',
      title: 'Greeneek stopped responding',
      message: 'The interface crashed repeatedly and could not recover automatically.',
      detail: 'Retry reloads the interface. Quit closes Greeneek; the session log is preserved.',
      buttons: ['Retry', 'Quit'],
      defaultId: 0,
    }).then(({ response }) => {
      if (isQuitting) return
      if (response === 0) {
        rendererReloads.length = 0
        if (!win.isDestroyed()) win.reload()
      } else {
        isQuitting = true
        app.quit()
      }
    })
  })
  mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
    rendererDiagnostics.push({ level: 'error', message: `preload failed (${preloadPath}): ${error.message}` })
    console.error(`[renderer] preload failed (${preloadPath}): ${error.message}`)
  })
  mainWindow.on('maximize', () => {
    if (frameless) void syncFramelessMaximizeIcon(mainWindow.webContents, true)
  })
  mainWindow.on('unmaximize', () => {
    if (frameless) void syncFramelessMaximizeIcon(mainWindow.webContents, false)
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('close', (event) => {
    if (!shouldHideWindowOnClose(isQuitting, trayAvailable)) return
    event.preventDefault()
    mainWindow?.hide()
  })
  mainWindow.on('closed', () => {
    mainWindow = undefined
  })

  return mainWindow.loadFile(STARTUP_PAGE)
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(TRAY_ICON))
  tray.setToolTip(APP_NAME)
  refreshTrayMenu()
  tray.on('click', () => void showMainWindow())
  trayAvailable = true
}

async function launch() {
  const userData = app.getPath('userData')
  const gnkHome = resolveDesktopGnkHome(process.env, userData)
  const launchRoot = launchRootDir(userData)
  const logPath = gnkLogPath(app.getPath('logs'))
  mkdirSync(launchRoot, { recursive: true })
  mkdirSync(gnkHome, { recursive: true })

  // Patch channel is a remote-code channel: inert without an embedded trust
  // root. A bad overlay is rolled back once boot health reaches its threshold.
  patchManager = createPatchManager({
    userData,
    channelUrl: PATCH_CHANNEL_URL,
    publicKeyHex: PATCH_PUBLIC_KEY,
    appVersion: app.getVersion(),
    shellVersion: process.versions.electron ?? app.getVersion(),
  })
  if (patchManager.enabled) {
    try {
      // The overlay is applied through a Node loader hook, so only module
      // resolution is redirected. The installed directory is never written.
      const { register } = await import('node:module')
      process.env.GNK_PATCH_APP_DIR = fileURLToPath(new URL('..', import.meta.url))
      process.env.GNK_PATCH_USER_DATA = userData
      register(new URL('./patch-loader.mjs', import.meta.url).href)
      await patchManager.rollbackIfUnhealthy()
      void patchManager.check().then(() => patchManager.startPeriodic())
    } catch {
      // A channel failure never blocks launch: bundled files remain in use.
    }
  }

  // Best-effort before start: the profile may not exist until first boot.
  await ensurePinnedStore(webProfileDir(gnkHome))

  // Registered before the window exists: the splash page and web UI invoke
  // bridge channels from `did-finish-load`, so handlers must already be in
  // place. The update manager boots later and reaches the channels through
  // the late-bound accessor.
  registerDesktopBridge({
    ipcMain,
    app,
    appDir: fileURLToPath(new URL('..', import.meta.url)),
    getUpdateManager: () => updateManager,
    getPatchManager: () => patchManager,
    getWindow: () => mainWindow,
  })

  const startupReady = createWindow()
  try {
    createTray()
  } catch (error) {
    console.warn(`System tray is unavailable: ${error instanceof Error ? error.message : String(error)}`)
  }

  const bootService = (safeMode) => {
    service = startGnkService({
      appDir: fileURLToPath(new URL('..', import.meta.url)),
      gnkHome,
      launchDir: launchRoot,
      logPath,
      safeMode,
      onProgress: () => console.log('gnk service is starting…'),
    })
    return service.ready
  }

  const finishBoot = async () => {
    await startupReady
    await clearStaleGnkAuthCookies(mainWindow.webContents.session.cookies, serviceUrl)
    await mainWindow?.loadURL(serviceUrl)
    // A page that loads but paints nothing is the blank window the user
    // reports. The shell waits for the application to render and, when it
    // never does, shows the reason over the page instead of a white window.
    const outcome = await waitForInterface({ window: mainWindow })
    if (outcome.ready) return
    const reason = await describeMissingInterface(serviceUrl)
    const diagnostics = diagnosticReport(rendererDiagnostics)
    console.error(`[renderer] ${reason}\n${diagnostics.join('\n')}`)
    await mainWindow?.webContents.executeJavaScript(interfaceFailureScript({ reason, diagnostics }))
      .catch((error) => {
        console.error(`[renderer] the failure page could not be shown: ${error instanceof Error ? error.message : String(error)}`)
      })
  }

  const failBoot = async (message) => {
    await dialog.showMessageBox({
      type: 'error',
      title: `${APP_NAME} failed to start`,
      message: 'Greeneek could not start.',
      detail: `${message}\n\nFull output is in the log file.`,
    })
    app.quit()
  }

  try {
    serviceUrl = await bootService(false)
    await finishBoot()
  } catch (error) {
    const failures = await recordBootFailure(userData)
    if (failures < SAFE_MODE_FAILURE_THRESHOLD) {
      const message = error instanceof Error ? error.message : String(error)
      await failBoot(message)
      return
    }
    service?.stop()
    await dialog.showMessageBox({
      type: 'info',
      title: `${APP_NAME} safe mode`,
      message: 'Greeneek failed to start repeatedly, so it is starting in safe mode.',
      detail: 'Only core plugins load. Disable the broken plugin in Settings, then restart to leave safe mode.',
      buttons: ['OK'],
    })
    try {
      serviceUrl = await bootService(true)
      await finishBoot()
    } catch (safeError) {
      const message = safeError instanceof Error ? safeError.message : String(safeError)
      await failBoot(message)
      return
    }
  }
  await clearBootFailures(userData)

  // Second attempt now that the profile exists.
  await ensurePinnedStore(webProfileDir(gnkHome))

  updateManager = undefined
  try {
    const autoUpdater = resolveAutoUpdater(await import('electron-updater'))
    if (autoUpdater === undefined) throw new Error('electron-updater module has no usable autoUpdater export')
    updateManager = createUpdateManager({ app, autoUpdater, dialog, shell, userData })
    updateManager.setPrepareToInstall(async () => {
      service?.stop()
    })
    updateManager.start()
  } catch (error) {
    // Self-update stays unavailable but the window, versions, and controls
    // keep working: the bridge degrades its update channels to unsupported.
    console.error(`Self-update is unavailable: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    void showMainWindow()
  })

  app.whenReady().then(launch)
}

app.on('activate', () => {
  void showMainWindow()
})

app.on('window-all-closed', () => {
  if (isQuitting || !trayAvailable) app.quit()
})

app.on('before-quit', () => {
  isQuitting = true
  try {
    updateManager?.stop()
  } catch {
    // Update manager teardown must never block quit.
  }
  service?.stop()
})

// Exported for tests that import the module graph without launching.
export { APP_NAME }
