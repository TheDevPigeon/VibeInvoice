import type { EventType } from './bus'

/** What a module declares in its module.ts. Pure data: imported by both the main process and the UI. */
export type ModuleDecl = {
  id: string
  /** Sidebar entry; `order` follows the menu order in the spec. */
  menu?: { label: string; path: string; order: number }
  emits: EventType[]
  listens: EventType[]
  jobs: string[]
}

const modules: ModuleDecl[] = []

export function register(decl: ModuleDecl) {
  if (modules.some((m) => m.id === decl.id)) throw new Error(`Module already registered: ${decl.id}`)
  modules.push(decl)
}

export const registeredModules = (): readonly ModuleDecl[] => modules
