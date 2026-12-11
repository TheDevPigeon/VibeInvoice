import { dialog } from 'electron'

/** Asks for a folder (the user may create one). Null when cancelled. */
export async function chooseFolder(): Promise<string | null> {
  const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
  return r.canceled ? null : (r.filePaths[0] ?? null)
}
