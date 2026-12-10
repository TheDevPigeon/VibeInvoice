import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  invoke: (channel: string, input?: unknown) => ipcRenderer.invoke('invoke', channel, input),
})
