/** node:path (POSIX), the two functions the main code uses. */
export function join(...parts: string[]): string {
  const out: string[] = []
  for (const seg of parts.join('/').split('/')) {
    if (seg === '..') out.pop()
    else if (seg && seg !== '.') out.push(seg)
  }
  return (parts[0]?.startsWith('/') ? '/' : '') + out.join('/')
}

export const basename = (path: string, ext?: string) => {
  const name = path.split('/').filter(Boolean).pop() ?? ''
  return ext && name.endsWith(ext) ? name.slice(0, -ext.length) : name
}

export default { join, basename }
