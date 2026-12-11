import { BrowserWindow } from 'electron'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from './fs'

/** Prints HTML to a PDF file with Electron's own engine (no dependency). Static page: JavaScript off. */
export async function printToPdf(html: string, outFile: string, tmpDir: string) {
  mkdirSync(tmpDir, { recursive: true })
  const page = join(tmpDir, `print-${crypto.randomUUID()}.html`)
  writeFileAtomic(page, html)
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, javascript: false },
  })
  try {
    await win.loadFile(page)
    const pdf = await win.webContents.printToPDF({
      pageSize: 'Letter',
      printBackground: true,
      preferCSSPageSize: true,
    })
    writeFileAtomic(outFile, pdf)
  } finally {
    win.destroy()
    rmSync(page, { force: true })
  }
}
