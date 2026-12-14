/**
 * Entry of the phone build, loaded before the screens: runs the desktop main code (database, sync, backups,
 * every IPC handler) in this page, and connects the screens to it without IPC.
 */
import './globals'
import { lifecycle } from '../main/lifecycle'
import { mainReady } from './shims/electron'
import '../main/index'

declare global {
  interface Window {
    __ceaLifecycle: (state: 'background' | 'foreground') => void
  }
}

// Copies, like real IPC: the screens never share objects with the main code.
window.api = {
  invoke: async (channel, input) =>
    structuredClone(await (await mainReady)({}, channel, structuredClone(input))) as never,
}

/** Called by Java when the app goes to the background (push to the sync folder) or comes back. */
window.__ceaLifecycle = (state) => {
  lifecycle.dispatchEvent(new Event(state))
  if (state === 'foreground') window.dispatchEvent(new Event('focus'))
}
