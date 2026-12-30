import { contextBridge, ipcRenderer } from 'electron'
import type { ViewState } from '../shared/types.ts'

const api = {
  state: (): Promise<ViewState> => ipcRenderer.invoke('state'),
  onState: (fn: (s: ViewState) => void) => {
    const listener = (_: unknown, s: ViewState) => fn(s)
    ipcRenderer.on('state', listener)
    return () => { ipcRenderer.off('state', listener) }
  },
  call: (action: string, ...args: unknown[]) => ipcRenderer.invoke('call', action, ...args),
  copy: (text: string): Promise<void> => ipcRenderer.invoke('copy', text),
  compact: (on: boolean): Promise<void> => ipcRenderer.invoke('compact', on),
}

export type Api = typeof api
contextBridge.exposeInMainWorld('atc', api)
