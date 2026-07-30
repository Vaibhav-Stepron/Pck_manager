import { create } from 'zustand'
import type { AppSettings, PackageManagerInfo, ThemeMode } from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/types'

interface SettingsState {
  settings: AppSettings
  managers: PackageManagerInfo[]
  loaded: boolean
  /** True while the OS reports dark colours, for theme: 'system'. */
  systemDark: boolean

  load: () => Promise<void>
  patch: (patch: Partial<AppSettings>) => Promise<void>
  reset: () => Promise<void>
  refreshManagers: (force?: boolean) => Promise<void>
  /** Applied from a main-process broadcast; does not write back. */
  adopt: (settings: AppSettings) => void
  setSystemDark: (dark: boolean) => void
}

/** Resolves `theme: 'system'` against the OS preference. */
export function isDark(theme: ThemeMode, systemDark: boolean): boolean {
  return theme === 'system' ? systemDark : theme === 'dark'
}

/**
 * Writes the resolved theme onto <html>.
 *
 * Done imperatively rather than through React because the class has to be on the
 * document element — above the React root — and because the font-scale and
 * reduced-motion flags are consumed by plain CSS.
 */
function applyToDocument(settings: AppSettings, systemDark: boolean): void {
  const root = document.documentElement
  root.classList.toggle('dark', isDark(settings.theme, systemDark))
  root.dataset.reducedMotion = String(settings.reducedMotion)
  root.style.setProperty('--app-font-scale', String(settings.fontScale))
  root.style.colorScheme = isDark(settings.theme, systemDark) ? 'dark' : 'light'
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  managers: [],
  loaded: false,
  systemDark: true,

  load: async () => {
    const [settings, managers] = await Promise.all([
      window.pkgpilot.settings.get(),
      window.pkgpilot.managers.detect()
    ])
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
    applyToDocument(settings, systemDark)
    set({ settings, managers, loaded: true, systemDark })
  },

  patch: async (patch) => {
    // Apply optimistically so a theme toggle feels instant, then reconcile with
    // whatever main actually stored (it clamps and validates).
    const optimistic = { ...get().settings, ...patch }
    applyToDocument(optimistic, get().systemDark)
    set({ settings: optimistic })

    const settings = await window.pkgpilot.settings.set(patch)
    applyToDocument(settings, get().systemDark)
    set({ settings })
  },

  reset: async () => {
    const settings = await window.pkgpilot.settings.reset()
    applyToDocument(settings, get().systemDark)
    set({ settings })
  },

  refreshManagers: async (force = false) => {
    set({ managers: await window.pkgpilot.managers.detect(force) })
  },

  adopt: (settings) => {
    applyToDocument(settings, get().systemDark)
    set({ settings })
  },

  setSystemDark: (systemDark) => {
    applyToDocument(get().settings, systemDark)
    set({ systemDark })
  }
}))

/** Convenience selector: the manager record for an id, if detected. */
export function useManager(id: string | null): PackageManagerInfo | null {
  return useSettingsStore((state) => state.managers.find((m) => m.id === id) ?? null)
}
