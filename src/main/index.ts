import { app, BrowserWindow, dialog, Notification, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createBus } from '../core/bus'
import { UserError } from '../core/errors'
import { SettingsSchema, defaultSettings, type Settings } from '../core/settings'
import { startScheduler } from '../core/scheduler'
import { t } from '../core/texts/fr'
import { backupDb, listBackups, pruneBackups, restoreFiles } from './db/backup'
import { openDb, tx } from './db/client'
import { allSettings, appendEvent, putSetting } from './db/core/repo'
import { exportAll } from './db/export'
import { migrateWithBackup } from './db/migrate'
import { loadDevice, saveDevice } from './device'
import { handle, listenIpc } from './ipc'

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

if (!app.requestSingleInstanceLock()) app.quit()
else void start()

async function start() {
  await app.whenReady()
  const device = loadDevice(dataDir)
  const db = openDb(dbFile)
  const preMigrationDir = join(dataDir, 'pre-migration-backups')
  mkdirSync(preMigrationDir, { recursive: true })
  await migrateWithBackup(db, migrationsDir, preMigrationDir, attachmentsDir)
  const bus = createBus((type, module, payload) => appendEvent(db, type, module, payload))

  const readSettings = (): Settings => {
    const stored = allSettings(db)
    return SettingsSchema.parse({ ...defaultSettings, ...stored })
  }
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

  handle('settings.get', readSettings)
  handle('settings.update', (input) => {
    tx(db, () => {
      for (const [key, value] of Object.entries(input)) putSetting(db, key, value)
      bus.emit('core', 'SettingsChanged', {})
    })
    return readSettings()
  })
  handle('backup.status', () => {
    const last = device.backupDir ? (listBackups(device.backupDir)[0]?.at ?? null) : null
    const stale = !last || Date.now() - Date.parse(last) > 7 * DAY
    return { dir: device.backupDir, last, stale, error: lastBackupError }
  })
  handle('backup.chooseDir', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    const dir = r.filePaths[0]
    if (r.canceled || !dir) return null
    device.backupDir = dir
    saveDevice(dataDir, device)
    return dir
  })
  handle('backup.now', runBackup)
  handle('backup.list', () => (device.backupDir ? listBackups(device.backupDir) : []))
  handle('backup.restore', async ({ file }) => {
    const dir = requireBackupDir()
    await backupDb(db, dir, attachmentsDir) // safety copy of the current data
    db.$client.close()
    restoreFiles(join(dir, file), dbFile, join(dir, 'attachments'), attachmentsDir)
    app.relaunch()
    app.exit(0)
    return null
  })
  handle('data.export', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    const dir = r.filePaths[0]
    if (r.canceled || !dir) return null
    const out = exportAll(db, dir)
    void shell.openPath(out)
    return out
  })
  listenIpc()

  startScheduler([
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
}

function createWindow() {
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
