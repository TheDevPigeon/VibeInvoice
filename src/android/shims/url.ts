/** node:url: only used by the desktop's cea-file protocol, which the phone replaces (Java serves /cea-file/). */
export const pathToFileURL = (path: string) => new URL(`file://${encodeURI(path)}`)
