import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const src = (path: string) => fileURLToPath(new URL(`src/${path}`, import.meta.url))

/**
 * Phone build (android/): the screens plus the desktop main code in one page. Electron, Node and better-sqlite3
 * are replaced by src/android/shims, which call the Java bridge. Output: out/android/web.
 */
export default defineConfig({
  root: src('renderer'),
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'cea-android-boot',
      // The main code must start before the screens ('pre': Vite then bundles the added script too).
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html.replace(
            '<script type="module"',
            '<script type="module" src="../android/boot.ts"></script>\n    $&',
          ),
      },
    },
  ],
  resolve: {
    alias: [
      { find: /^electron$/, replacement: src('android/shims/electron.ts') },
      { find: /^better-sqlite3$/, replacement: src('android/shims/sqlite.ts') },
      { find: /^node:(fs|path|os|crypto|url)$/, replacement: src('android/shims/$1.ts') },
      { find: /^.*\/shared\/attachmentUrl$/, replacement: src('android/attachmentUrl.ts') },
    ],
  },
  build: { outDir: fileURLToPath(new URL('out/android/web', import.meta.url)), emptyOutDir: true },
})
