import { create } from 'zustand'

/** Where the sidebar can take you. Order here is the order in the sidebar. */
export type ViewId =
  | 'dashboard'
  | 'packages'
  | 'dependencies'
  | 'scripts'
  | 'tasks'
  | 'settings'

interface NavState {
  view: ViewId
  /** Collapsed sidebar shows icons only; also forced on narrow windows. */
  sidebarCollapsed: boolean
  /** Height of the bottom task dock in px; 0 means hidden. */
  dockOpen: boolean

  go: (view: ViewId) => void
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setDockOpen: (open: boolean) => void
  toggleDock: () => void
}

export const useNavStore = create<NavState>((set) => ({
  view: 'dashboard',
  sidebarCollapsed: false,
  dockOpen: false,

  go: (view) => set({ view }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setDockOpen: (dockOpen) => set({ dockOpen }),
  toggleDock: () => set((state) => ({ dockOpen: !state.dockOpen }))
}))
