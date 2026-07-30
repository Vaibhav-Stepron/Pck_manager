import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AppSettings, PackageManagerId, RecentProject } from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/types'

/**
 * Tiny JSON-file settings store.
 *
 * Deliberately not `electron-store`: that package is ESM-only in its current
 * major, which fights electron-vite's CJS main bundle, and we need about 40 lines
 * of behaviour. Writes go through a temp file + rename so a crash mid-write can't
 * leave a truncated config behind.
 */

const MAX_RECENT = 12

let filePath = ''
let cache: AppSettings = { ...DEFAULT_SETTINGS }
let listeners: ((settings: AppSettings) => void)[] = []

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.min(max, Math.max(min, n))
}

function sanitizeRecent(value: unknown): RecentProject[] {
  if (!Array.isArray(value)) return []
  const out: RecentProject[] = []
  const seen = new Set<string>()
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue
    const entry = raw as Partial<RecentProject>
    if (typeof entry.path !== 'string' || entry.path === '' || seen.has(entry.path)) continue
    seen.add(entry.path)
    out.push({
      path: entry.path,
      name: typeof entry.name === 'string' ? entry.name : entry.path,
      lastOpenedAt: typeof entry.lastOpenedAt === 'number' ? entry.lastOpenedAt : 0,
      manager: (entry.manager ?? null) as PackageManagerId | null
    })
  }
  return out.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, MAX_RECENT)
}

/** Merges persisted values over the defaults, validating each field. */
function coerce(raw: unknown): AppSettings {
  const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<AppSettings>
  const managers: PackageManagerId[] = ['npm', 'yarn', 'pnpm', 'bun', 'deno']

  return {
    theme:
      input.theme === 'light' || input.theme === 'dark' || input.theme === 'system'
        ? input.theme
        : DEFAULT_SETTINGS.theme,
    defaultManager: managers.includes(input.defaultManager as PackageManagerId)
      ? (input.defaultManager as PackageManagerId)
      : DEFAULT_SETTINGS.defaultManager,
    reducedMotion: input.reducedMotion === true,
    keepFinishedTasks: input.keepFinishedTasks !== false,
    logBufferSize: clampNumber(input.logBufferSize, DEFAULT_SETTINGS.logBufferSize, 500, 50_000),
    confirmDestructive: input.confirmDestructive !== false,
    autoRescan: input.autoRescan !== false,
    fontScale: clampNumber(input.fontScale, 1, 0.8, 1.4),
    recentProjects: sanitizeRecent(input.recentProjects)
  }
}

export function initSettings(): AppSettings {
  filePath = join(app.getPath('userData'), 'settings.json')
  try {
    cache = coerce(JSON.parse(readFileSync(filePath, 'utf8')))
  } catch {
    // Missing or corrupt — start from defaults without complaining.
    cache = { ...DEFAULT_SETTINGS }
  }
  return cache
}

export function getSettings(): AppSettings {
  return cache
}

function persist(): void {
  if (!filePath) return
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    const temp = `${filePath}.tmp`
    writeFileSync(temp, JSON.stringify(cache, null, 2), 'utf8')
    renameSync(temp, filePath)
  } catch (error) {
    console.error('[settings] failed to persist:', error)
  }
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  cache = coerce({ ...cache, ...patch })
  persist()
  for (const listener of listeners) listener(cache)
  return cache
}

export function resetSettings(): AppSettings {
  cache = { ...DEFAULT_SETTINGS }
  persist()
  for (const listener of listeners) listener(cache)
  return cache
}

export function onSettingsChanged(listener: (settings: AppSettings) => void): () => void {
  listeners.push(listener)
  return () => {
    listeners = listeners.filter((l) => l !== listener)
  }
}

/* ---------------- recent projects ---------------- */

export function rememberProject(path: string, name: string, manager: PackageManagerId | null): AppSettings {
  const others = cache.recentProjects.filter((p) => p.path !== path)
  return updateSettings({
    recentProjects: [{ path, name, manager, lastOpenedAt: Date.now() }, ...others].slice(0, MAX_RECENT)
  })
}

export function forgetProject(path: string): AppSettings {
  return updateSettings({ recentProjects: cache.recentProjects.filter((p) => p.path !== path) })
}

export function clearRecentProjects(): AppSettings {
  return updateSettings({ recentProjects: [] })
}
