/**
 * Test stand-in for android/app/.../Bridge.java: the same methods and answers, done by Node (fs, better-sqlite3),
 * served over HTTP. The page calls it with synchronous XHR, as Java answers JavaScript synchronously.
 * Keep it in step with Bridge.java.
 */
import Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { createServer, type Server } from 'node:http'
import { extname, join } from 'node:path'

type Args = Record<string, unknown> & { path: string; id: number }
type Wire = { $b64: string }
const isWire = (v: unknown): v is Wire => typeof v === 'object' && v !== null && '$b64' in v

export type Mock = {
  url: string
  /** Paths the next picker returns (null = cancelled). */
  nextPick: (string[] | null)[]
  /** Calls that would leave the app (open a file, send an email, toast). */
  log: { method: string; args: Args }[]
  close: () => Promise<void>
}

const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
}

export async function startMockBridge(webDir: string, dataDir: string): Promise<Mock> {
  const resourcesDir = join(dataDir, '..', 'resources')
  fs.cpSync('src/main/db/migrations', join(resourcesDir, 'migrations'), { recursive: true })
  const dbs = new Map<number, Database.Database>()
  let nextDb = 0
  const mock: Mock = { url: '', nextPick: [], log: [], close: () => Promise.resolve() }
  const db = (a: Args) => {
    const d = dbs.get(a.id)
    if (!d) throw Object.assign(new Error('database closed'), { sqlite: true })
    return d
  }
  const toParam = (v: unknown) =>
    isWire(v) ? Buffer.from(v.$b64, 'base64') : typeof v === 'boolean' ? Number(v) : v

  const run = (m: string, a: Args): unknown => {
    switch (m) {
      case 'fs.exists':
        return fs.existsSync(a.path)
      case 'fs.read':
        return fs.readFileSync(a.path).toString(a.text ? 'utf8' : 'base64')
      case 'fs.write':
        fs.writeFileSync(a.path, typeof a.text === 'string' ? a.text : Buffer.from(String(a.b64), 'base64'), {
          flush: true,
        })
        return null
      case 'fs.rename':
        return fs.renameSync(String(a.from), String(a.to)) ?? null
      case 'fs.copy':
        return fs.copyFileSync(String(a.from), String(a.to)) ?? null
      case 'fs.rm':
        return fs.rmSync(a.path, { force: !!a.force, recursive: !!a.recursive }) ?? null
      case 'fs.mkdir':
        return fs.mkdirSync(a.path, { recursive: !!a.recursive }) ?? null
      case 'fs.readdir':
        return fs.readdirSync(a.path)
      case 'fs.stat': {
        const s = fs.statSync(a.path)
        return { size: s.size, mtimeMs: s.mtimeMs, dir: s.isDirectory() }
      }
      case 'os.info':
        return {
          deviceName: 'Galaxy S24 Ultra (test)',
          dataDir,
          cacheDir: join(dataDir, '..', 'cache'),
          resourcesDir,
        }
      case 'hash.sha256':
        return createHash('sha256')
          .update(Buffer.from(String(a.b64), 'base64'))
          .digest('hex')
      case 'db.open': {
        dbs.set(
          ++nextDb,
          new Database(String(a.file), { readonly: !!a.readonly, fileMustExist: !!a.mustExist }),
        )
        return nextDb
      }
      case 'db.close':
        dbs.get(a.id)?.close()
        dbs.delete(a.id)
        return null
      case 'db.closeAll':
        for (const d of dbs.values()) d.close()
        dbs.clear()
        return null
      case 'db.exec': {
        const stmt = db(a).prepare(String(a.sql))
        const params = (a.params as unknown[]).map(toParam)
        if (a.mode === 'run' || !stmt.reader) {
          const r = stmt.run(...params)
          return a.mode === 'run' ? { changes: r.changes, lastInsertRowid: 0 } : { columns: [], rows: [] }
        }
        const rows = (stmt.raw(true).all(...params) as unknown[][]).map((r) =>
          r.map((v) => (Buffer.isBuffer(v) ? { $b64: v.toString('base64') } : v)),
        )
        return { columns: stmt.columns().map((c) => c.name), rows }
      }
      case 'db.begin':
        return db(a).exec('BEGIN IMMEDIATE') && null
      case 'db.commit':
        return db(a).exec('COMMIT') && null
      case 'db.rollback':
        return db(a).exec('ROLLBACK') && null
      case 'db.vacuumInto':
        return db(a).prepare('VACUUM INTO ?').run(String(a.file)) && null
      case 'image.info':
        return { width: 1, height: 1 }
      case 'image.jpeg':
        return fs.readFileSync(a.path).toString('base64')
      case 'ui.pick': {
        const paths = mock.nextPick.shift()
        return paths === undefined ? null : paths
      }
      case 'pdf.print':
        return { b64: Buffer.from('%PDF-1.4\n%test\n').toString('base64') }
      case 'ui.toast':
      case 'ui.open':
      case 'ui.view':
      case 'ui.mail':
        mock.log.push({ method: m, args: a })
        return true
      default:
        throw new Error(`unknown method ${m}`)
    }
  }

  const answer = (m: string, json: string) => {
    try {
      return JSON.stringify({ value: run(m, JSON.parse(json) as Args) ?? null })
    } catch (e) {
      const err = e as NodeJS.ErrnoException & { sqlite?: boolean }
      return JSON.stringify({
        error: err.message,
        code: err.code ?? null,
        sqlite: e instanceof Database.SqliteError || !!err.sqlite,
      })
    }
  }

  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')
    if (req.method === 'POST') {
      let body = ''
      req.on('data', (c: Buffer) => (body += c.toString()))
      req.on('end', () => res.end(answer(url.searchParams.get('m') ?? '', body)))
      return
    }
    const file = url.pathname.startsWith('/cea-file/attachments/')
      ? join(dataDir, 'attachments', url.pathname.split('/').pop() ?? '')
      : join(webDir, url.pathname === '/' ? 'index.html' : url.pathname)
    if (!fs.existsSync(file)) return res.writeHead(404).end()
    res
      .writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
      .end(fs.readFileSync(file))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  mock.url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`
  mock.close = () => new Promise((resolve) => server.close(() => resolve()))
  return mock
}

/** Installed in the page before it loads: what Java's addJavascriptInterface provides on the phone. */
export const pageBridge = () => {
  const call = (method: string, json: string) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/bridge?m=${method}`, false)
    xhr.send(json)
    return xhr.responseText
  }
  Object.assign(window, {
    CeaNative: {
      call,
      callAsync: (method: string, json: string, id: number) =>
        setTimeout(() =>
          (window as unknown as { __ceaResolve: (id: number, json: string) => void }).__ceaResolve(
            id,
            call(method, json),
          ),
        ),
    },
  })
}
