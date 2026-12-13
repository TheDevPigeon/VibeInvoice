import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {},
  // Sandboxed preloads must be CommonJS.
  preload: { build: { rolldownOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  // electron-vite turns minifying off; on for the screens: less to load and parse at every launch.
  renderer: { plugins: [react(), tailwindcss()], build: { minify: true } },
})
