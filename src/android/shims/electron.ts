/**
 * Electron, as the main code uses it, on the phone. The window is the WebView itself; dialogs, opening files and
 * PDF printing are done by Java (android/app/.../Bridge.java).
 */
import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'
import { fromBase64, native, nativeAsync, type Bytes } from '../native'
import { statSync } from './fs'

type Main = (event: object, channel: unknown, input: unknown) => Promise<unknown>
let main: ((m: Main) => void) | null = null
/** Resolves once the main code has registered its IPC entry point (after migrations). */
export const mainReady = new Promise<Main>((resolve) => (main = resolve))

export const ipcMain = { handle: (_channel: 'invoke', fn: Main) => main?.(fn) }

const toast = (text: string) => native('ui.toast', { text })
const info = () => native<{ dataDir: string }>('os.info')

let relaunching = false
export const app = {
  isPackaged: true,
  getPath: () => info().dataDir,
  setPath: () => undefined,
  getAppPath: () => '',
  requestSingleInstanceLock: () => true,
  whenReady: () => Promise.resolve(),
  on: () => app,
  quit: () => undefined,
  relaunch: () => {
    relaunching = true
  },
  /** After an import or a restore the desktop restarts; the phone reloads the page (the database reopens). */
  exit: () => {
    if (relaunching) location.reload()
  },
}

export const protocol = { registerSchemesAsPrivileged: () => undefined, handle: () => undefined }
export const net = { fetch: () => Promise.reject(new Error('no network')) }
export const session = { defaultSession: { setSpellCheckerEnabled: () => undefined } }

export class Notification {
  constructor(private o: { title: string; body: string }) {}
  show() {
    toast(this.o.body)
  }
}

type Picked = string[] | { error: 'needs-access' | 'not-local' }
export const dialog = {
  async showOpenDialog(o: { properties: string[]; filters?: { extensions: string[] }[] }) {
    const r = await nativeAsync<Picked | null>('ui.pick', {
      folder: o.properties.includes('openDirectory'),
      multiple: o.properties.includes('multiSelections'),
      extensions: o.filters?.flatMap((f) => f.extensions) ?? [],
    })
    if (r && 'error' in r)
      throw new UserError(r.error === 'needs-access' ? t.android.needsAccess : t.android.phoneFolderOnly)
    return { canceled: !r?.length, filePaths: r ?? [] }
  },
  showErrorBox: (_title: string, content: string) => toast(content),
}

/** A file shown "in its folder" just before a mailto link (sending an invoice) becomes the email's attachment. */
let shown: string | null = null
export const shell = {
  async openPath(path: string) {
    if (statSync(path).isDirectory()) {
      toast(t.android.savedIn(path))
      return ''
    }
    return native<boolean>('ui.open', { path }) ? '' : t.android.noApp
  },
  showItemInFolder(file: string) {
    shown = file
    setTimeout(() => {
      if (shown === file) toast(t.android.savedIn(file.slice(0, file.lastIndexOf('/'))))
      shown = null
    })
  },
  async openExternal(url: string) {
    const mail = /^mailto:([^?]*)\??(.*)$/.exec(url)
    if (!mail) return void native('ui.view', { url })
    const q = new URLSearchParams(mail[2])
    native('ui.mail', {
      to: decodeURIComponent(mail[1] ?? ''),
      subject: q.get('subject') ?? '',
      body: q.get('body') ?? '',
      file: shown,
    })
    shown = null
  },
}

export class BrowserWindow {
  static getAllWindows = () => []
  private file = ''
  webContents = {
    on: () => undefined,
    setWindowOpenHandler: () => undefined,
    printToPDF: async (): Promise<Bytes> => {
      const r = await nativeAsync<{ b64: string } | { error: 'print-dialog' }>('pdf.print', {
        file: this.file,
      })
      if ('error' in r) throw new UserError(t.android.printDialog)
      return fromBase64(r.b64)
    },
  }
  loadFile(file: string) {
    this.file = file
    return Promise.resolve()
  }
  loadURL = () => Promise.resolve()
  destroy = () => undefined
  focus = () => undefined
}

/** Photos: Java decodes (HEIC included), applies the camera's rotation and re-encodes as JPEG. */
export const nativeImage = {
  createFromPath(path: string) {
    const size = native<{ width: number; height: number }>('image.info', { path })
    const image = (maxEdge: number) => ({
      isEmpty: () => size.width === 0,
      getSize: () => size,
      resize: (o: { width?: number; height?: number }) => image(o.width ?? o.height ?? maxEdge),
      toJPEG: (quality: number) => fromBase64(native<string>('image.jpeg', { path, maxEdge, quality })),
    })
    return image(Math.max(size.width, size.height))
  },
}
