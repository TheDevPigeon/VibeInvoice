// An empty phone-sized window: tests/e2e/android.e2e.ts loads the Android bundle in it (Electron's Chromium, no extra browser).
import { app, BrowserWindow } from 'electron'

app
  .whenReady()
  .then(() => new BrowserWindow({ width: 412, height: 915, useContentSize: true }).loadURL('about:blank'))
