import { app, BrowserWindow, dialog, net, Notification, protocol, session, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBus } from '../core/bus'
import type { SyncView } from '../core/contract'
import { UserError } from '../core/errors'
import { SettingsSchema, defaultSettings, type Settings } from '../core/settings'
import { startScheduler } from '../core/scheduler'
import { t } from '../core/texts/fr'
import { backupDb, checkBackup, listBackups, pruneBackups, restoreFiles } from './db/backup'
import { CHANGE_SEQ, openDb, tx } from './db/client'
import { allSettings, appendEvent, getSetting, insertAttachment, putSetting } from './db/core/repo'
import { exportAll } from './db/export'
import { migrateWithBackup } from './db/migrate'
import { loadDevice, saveDevice, type Device } from './device'
import { ATTACHMENT_NAME, storeFile } from './files/attachments'
import { prepareImage } from './files/images'
import '../modules'
import { setupCustomerExport, setupCustomers } from '../modules/customers/main'
import { setupAppointments } from '../modules/appointments/main'
import { setupDashboard } from '../modules/dashboard/main'
import { setupExpenses } from '../modules/expenses/main'
import { setupInvoicing } from '../modules/invoicing/main'
import { setupPayments } from '../modules/payments/main'
import { setupServices } from '../modules/services/main'
import { seed } from './seed'
import { importWithBackup, keepLocal, push, releaseLock, syncStatus, takeLock } from './files/sync'
import { chooseFolder } from './dialogs'
import { handle, listenIpc } from './ipc'
import { lifecycle } from './lifecycle'

// Dev and tests never touch the real data folder.
const dataDir =
  process.env.CEA_DATA_DIR ??
  (app.isPackaged ? app.getPath('userData') : join(app.getPath('appData'), 'cantin-esthetique-auto-dev'))
app.setPath('userData', dataDir)
mkdirSync(dataDir, { recursive: true })

const dbFile = join(dataDir, 'cea.db')
const attachmentsDir = join(dataDir, 'attachments')
const migrationsDir = app.isPackaged
  ? join(process.resourcesPath, 'migrations')
  : join(app.getAppPath(), 'src/main/db/migrations')
const DAY = 86_400_000

// Photos and receipts are shown through this read-only scheme, never through file:// URLs.
protocol.registerSchemesAsPrivileged([{ scheme: 'cea-file', privileges: { standard: true, secure: true } }])

if (!app.requestSingleInstanceLock()) app.quit()
else void start()

async function start() {
  await app.whenReady()
  const device = loadDevice(dataDir)
  const db = openDb(dbFile)
  // Automatic backups (before a migration or a sync import) land here when no backup folder is chosen.
  const safetyDir = join(dataDir, 'safety-backups')
  mkdirSync(safetyDir, { recursive: true })
  const schemaVersion = await migrateWithBackup(db, migrationsDir, safetyDir, attachmentsDir)
  const bus = createBus((type, module, payload) => appendEvent(db, type, module, payload))
  const readSettings = (): Settings => {
    const stored = allSettings(db)
    return SettingsSchema.parse({ ...defaultSettings, ...stored })
  }
  const customers = setupCustomers(db, bus, attachmentsDir)
  const services = setupServices(db)
  const choosePdfDir = async () => {
    const dir = await chooseFolder()
    if (!dir) return null
    device.pdfDir = dir
    saveDevice(dataDir, device)
    return dir
  }
  const invoicing = setupInvoicing(
    db,
    bus,
    { customers, settings: () => readSettings() },
    {
      attachmentsDir,
      tmpDir: join(dataDir, 'tmp'),
      pdfDir: async () => device.pdfDir ?? (await choosePdfDir()),
    },
  )
  const appointments = setupAppointments(
    db,
    bus,
    { customers, invoicing: invoicing.svc, settings: () => readSettings() },
    join(dataDir, 'tmp'),
  )
  const payments = setupPayments(db, bus, invoicing.svc, appointments.svc)
  const expenses = setupExpenses(db, bus, () => readSettings(), attachmentsDir)
  setupCustomerExport(
    { customers, invoicing: invoicing.svc, appointments: appointments.svc, payments },
    attachmentsDir,
  )
  setupDashboard({
    invoicing: invoicing.svc,
    payments,
    expenses,
    appointments: appointments.svc,
    settings: () => readSettings(),
  })
  if (process.argv.includes('--seed') && !app.isPackaged)
    seed(customers, services, invoicing.svc, payments, appointments.svc, expenses)

  protocol.handle('cea-file', (request) => {
    const name = new URL(request.url).pathname.slice(1)
    if (!ATTACHMENT_NAME.test(name)) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(join(attachmentsDir, name)).toString())
  })

  const requireBackupDir = () => {
    if (!device.backupDir) throw new UserError(t.backup.noFolder)
    return device.backupDir
  }
  let lastBackupError: string | null = null
  const runBackup = async () => {
    const dir = requireBackupDir()
    try {
      const file = await backupDb(db, dir, attachmentsDir)
      pruneBackups(dir, readSettings().backupKeep)
      lastBackupError = null
      bus.emit('core', 'BackupCompleted', { file })
      return file
    } catch (e) {
      lastBackupError = e instanceof UserError ? e.message : t.errors.unexpected
      bus.emit('core', 'BackupFailed', { reason: lastBackupError })
      throw e
    }
  }

  const local = { db, dbFile, dataDir, attachmentsDir, schemaVersion }
  const remember = (synced: Partial<Device>) => {
    Object.assign(device, synced)
    saveDevice(dataDir, device)
  }
  // The lock is only advisory: failing to write it must never stop the app.
  const lock = () => {
    try {
      return takeLock(device)
    } catch (e) {
      console.error('[sync lock]', e)
      return null
    }
  }
  let openedElsewhere = lock()
  const syncView = (): SyncView => ({
    dir: device.syncDir,
    status: syncStatus(local, device),
    openedElsewhere,
  })
  /** Runs a step that closes the database, then always restarts: a failure after closing would leave the app without data. */
  const swapAndRelaunch = async (swap: () => Promise<void> | void) => {
    try {
      await swap()
    } catch (e) {
      if (db.$client.open) throw e // failed before closing: the app keeps working and shows the error
      console.error('[swap]', e)
      dialog.showErrorBox(t.app.name, e instanceof UserError ? e.message : t.errors.unexpected)
    }
    app.relaunch()
    app.exit(0)
    return null
  }
  const importAndRelaunch = () =>
    swapAndRelaunch(async () =>
      remember(await importWithBackup(local, device, device.backupDir ?? safetyDir)),
    )

  handle('settings.get', readSettings)
  handle('settings.update', (input) => {
    tx(db, () => {
      for (const [key, value] of Object.entries(input)) putSetting(db, key, value)
      bus.emit('core', 'SettingsChanged', {})
    })
    return readSettings()
  })
  handle('settings.chooseLogo', async () => {
    const r = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
    })
    const path = r.filePaths[0]
    if (r.canceled || !path) return readSettings()
    const image = prepareImage(path)
    const file = storeFile(image.bytes, image.ext, image.mimeType, image.name, attachmentsDir)
    const logo = `${file.sha256}.${image.ext}`
    tx(db, () => {
      insertAttachment(db, {
        id: crypto.randomUUID(),
        ...file,
        ownerType: 'company',
        ownerId: 'company',
        label: 'logo',
      })
      putSetting(db, 'logo', logo)
      bus.emit('core', 'SettingsChanged', {})
    })
    return readSettings()
  })
  handle('pdf.dir', () => device.pdfDir)
  handle('pdf.chooseDir', choosePdfDir)
  handle('backup.status', () => {
    const last = device.backupDir ? (listBackups(device.backupDir)[0]?.at ?? null) : null
    const stale = !last || Date.now() - Date.parse(last) > 7 * DAY
    return { dir: device.backupDir, last, stale, error: lastBackupError }
  })
  handle('backup.chooseDir', async () => {
    const dir = await chooseFolder()
    if (!dir) return null
    device.backupDir = dir
    saveDevice(dataDir, device)
    return dir
  })
  handle('backup.now', runBackup)
  handle('backup.list', () => (device.backupDir ? listBackups(device.backupDir) : []))
  handle('backup.restore', ({ file }) =>
    swapAndRelaunch(async () => {
      const dir = requireBackupDir()
      checkBackup(join(dir, file))
      await backupDb(db, dir, attachmentsDir) // safety copy of the current data
      db.$client.close()
      restoreFiles(join(dir, file), dbFile, join(dir, 'attachments'), attachmentsDir)
    }),
  )
  handle('data.export', async () => {
    const dir = await chooseFolder()
    if (!dir) return null
    const out = exportAll(db, dir)
    void shell.openPath(out)
    return out
  })
  handle('sync.status', syncView)
  handle('sync.chooseDir', async () => {
    const dir = await chooseFolder()
    if (!dir) return syncView()
    releaseLock(device)
    // New folder: nothing synced yet. Data typed on this computer counts as a change, so it is never silently replaced.
    const untouched = Number(getSetting(db, CHANGE_SEQ) ?? 0) === 0
    remember({ syncDir: dir, baseVersion: 0, syncedChangeSeq: untouched ? 0 : -1 })
    openedElsewhere = lock()
    return syncView()
  })
  handle('sync.now', async () => {
    const { status } = syncView()
    if (status.kind === 'local-newer') remember(await push(local, device))
    else if (status.kind !== 'up-to-date') throw new UserError(syncMessage(status.kind))
    return syncView()
  })
  handle('sync.import', () => {
    if (syncView().status.kind !== 'import') throw new UserError(t.sync.remoteNewer)
    return importAndRelaunch()
  })
  handle('sync.resolve', async ({ keep }) => {
    if (syncView().status.kind !== 'conflict') return syncView()
    if (keep === 'remote') return importAndRelaunch()
    remember(await keepLocal(local, device, device.backupDir ?? safetyDir))
    return syncView()
  })
  listenIpc()

  startScheduler([
    ...invoicing.jobs,
    ...appointments.jobs,
    {
      id: 'backup.daily',
      run: async () => {
        if (!device.backupDir) return
        const last = listBackups(device.backupDir)[0]?.at
        if (last && Date.now() - Date.parse(last) < DAY) return
        await runBackup().catch((e: unknown) => {
          new Notification({ title: t.app.name, body: `${t.backup.failed} ${lastBackupError ?? ''}` }).show()
          throw e
        })
      },
    },
  ])

  createWindow()
  app.on('second-instance', () => BrowserWindow.getAllWindows()[0]?.focus())
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => db.$client.open && db.$client.close())

  // Push when leaving. Never when the sync folder holds a newer version: that is an import or a conflict, decided at next open.
  const leave = async () => {
    if (syncStatus(local, device).kind === 'local-newer') remember(await push(local, device))
    releaseLock(device)
  }
  const leaveFailed = (err: unknown) => `${t.sync.closeFailed} ${err instanceof UserError ? err.message : ''}`
  lifecycle.addEventListener('background', () => {
    if (!device.syncDir) return
    leave().catch((err: unknown) => {
      console.error('[sync on background]', err)
      new Notification({ title: t.app.name, body: leaveFailed(err) }).show()
    })
  })
  lifecycle.addEventListener('foreground', () => {
    openedElsewhere = lock()
  })
  let closing = false
  app.on('before-quit', (e) => {
    if (closing || !device.syncDir) return
    e.preventDefault()
    closing = true
    void (async () => {
      try {
        await leave()
      } catch (err) {
        console.error('[sync on close]', err)
        dialog.showErrorBox(t.app.name, leaveFailed(err))
      } finally {
        app.quit()
      }
    })()
  })
}

function syncMessage(kind: SyncView['status']['kind']): string {
  if (kind === 'off' || kind === 'missing-dir') return t.sync.missingDir
  if (kind === 'incomplete') return t.sync.incomplete
  if (kind === 'newer-schema') return t.sync.newerSchema
  return t.sync.remoteNewer
}

function createWindow() {
  // Outside macOS (native spellchecker), Electron downloads its dictionaries from Google: the app stays offline.
  if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerEnabled(false)
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    title: t.app.name,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  // No remote content, ever: block navigation and new windows.
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}
