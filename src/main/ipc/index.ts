import { BrowserWindow, app, dialog, ipcMain, shell } from 'electron'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, relative, resolve } from 'node:path'
import { EVENT, INVOKE, type WindowCommand, type WindowState } from '@shared/ipc'
import type {
  AppSettings,
  CommandPreview,
  ProjectScanResult,
  SystemInfo,
  Task
} from '@shared/types'
import { getAudit, getOutdated, lookupPackage } from '../services/analysis'
import { getResolvedPath } from '../services/env'
import { buildCommand, detectManagers, invalidateManagerCache } from '../services/package-managers'
import {
  cancelTask,
  clearFinishedTasks,
  listTasks,
  startTask
} from '../services/process-manager'
import { measureNodeModules, scanProject } from '../services/project-scanner'
import {
  clearRecentProjects,
  forgetProject,
  getSettings,
  rememberProject,
  resetSettings,
  updateSettings
} from '../services/settings-store'
import {
  ValidationError,
  asAbsolutePath,
  asManagerAction,
  asManagerId,
  asPackageSpec,
  asPlainString,
  taskKindFor
} from './validate'

/* ------------------------------------------------------------------ *
 * Error shaping
 * ------------------------------------------------------------------ */

export interface IpcFailure {
  ok: false
  error: string
  /** True for validation problems, which are the user's to fix, not bugs. */
  expected: boolean
}

export type IpcResult<T> = ({ ok: true } & T) | IpcFailure

/**
 * Wraps a handler so a thrown error becomes a structured result instead of a
 * rejected promise. A rejection across `invoke` loses the stack and arrives in the
 * renderer as an opaque "Error invoking remote method", which is useless to show
 * a user.
 */
function handle<Args extends unknown[], Result>(
  channel: string,
  fn: (...args: Args) => Promise<Result> | Result
): void {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      const value = await fn(...(args as Args))
      return { ok: true, ...(value as object) }
    } catch (error) {
      const expected = error instanceof ValidationError
      const message = error instanceof Error ? error.message : String(error)
      if (!expected) console.error(`[ipc:${channel}]`, error)
      return { ok: false, error: message, expected } satisfies IpcFailure
    }
  })
}

/* ------------------------------------------------------------------ *
 * Path safety
 * ------------------------------------------------------------------ */

/**
 * Confirms `target` really sits inside `root`.
 *
 * `startsWith` on strings is not enough — `/home/me/app-secrets` starts with
 * `/home/me/app`. Comparing the relative path catches that, and also catches
 * `..` traversal and absolute escapes.
 */
function assertInside(root: string, target: string): string {
  const resolvedRoot = resolve(root)
  const resolvedTarget = resolve(root, target)
  const rel = relative(resolvedRoot, resolvedTarget)
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
    throw new ValidationError('That file is outside the project directory.')
  }
  return resolvedTarget
}

/* ------------------------------------------------------------------ *
 * Registration
 * ------------------------------------------------------------------ */

export function registerIpcHandlers(getWindow: () => BrowserWindow | null): void {
  /* ---------------- system ---------------- */

  handle(INVOKE.systemInfo, (): { info: SystemInfo } => ({
    info: {
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.versions.node,
      electronVersion: process.versions.electron,
      chromeVersion: process.versions.chrome,
      appVersion: app.getVersion(),
      homedir: homedir(),
      resolvedPath: getResolvedPath()
    }
  }))

  handle(INVOKE.openExternal, async (rawUrl: unknown) => {
    const url = asPlainString(rawUrl, 'url', 2048)
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new ValidationError('That is not a valid URL.')
    }
    // Only ever hand http(s) to the OS — `file:` or a custom scheme here would
    // let a crafted registry `homepage` field launch something local.
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new ValidationError('Only http and https links can be opened.')
    }
    await shell.openExternal(parsed.toString())
    return {}
  })

  handle(INVOKE.showItemInFolder, (rawPath: unknown) => {
    shell.showItemInFolder(asAbsolutePath(rawPath))
    return {}
  })

  handle(INVOKE.windowControl, (rawCommand: unknown) => {
    const window = getWindow()
    if (!window) return {}
    const command = asPlainString(rawCommand, 'command', 32) as WindowCommand

    switch (command) {
      case 'minimize':
        window.minimize()
        break
      case 'maximize':
        window.maximize()
        break
      case 'unmaximize':
        window.unmaximize()
        break
      case 'toggle-maximize':
        if (window.isMaximized()) window.unmaximize()
        else window.maximize()
        break
      case 'close':
        window.close()
        break
      default:
        throw new ValidationError(`Unknown window command: ${command}`)
    }
    return {}
  })

  handle(INVOKE.windowState, (): { state: WindowState } => {
    const window = getWindow()
    return {
      state: {
        maximized: window?.isMaximized() ?? false,
        fullscreen: window?.isFullScreen() ?? false,
        focused: window?.isFocused() ?? false,
        platform: process.platform
      }
    }
  })

  /* ---------------- settings ---------------- */

  handle(INVOKE.settingsGet, (): { settings: AppSettings } => ({ settings: getSettings() }))

  handle(INVOKE.settingsSet, (patch: unknown): { settings: AppSettings } => {
    if (typeof patch !== 'object' || patch === null) {
      throw new ValidationError('Settings patch must be an object.')
    }
    // updateSettings re-validates every field, so a bad value can't be stored.
    return { settings: updateSettings(patch as Partial<AppSettings>) }
  })

  handle(INVOKE.settingsReset, (): { settings: AppSettings } => ({ settings: resetSettings() }))

  /* ---------------- package managers ---------------- */

  handle(INVOKE.managersDetect, async (force: unknown) => {
    if (force === true) invalidateManagerCache()
    return { managers: await detectManagers(force === true) }
  })

  /* ---------------- project ---------------- */

  const openProject = async (root: string): Promise<{ result: ProjectScanResult }> => {
    const result = await scanProject(root, getSettings().defaultManager)
    if (result.ok) {
      rememberProject(result.project.path, result.project.name, result.project.suggestedManager)
    }
    return { result }
  }

  handle(INVOKE.projectPick, async () => {
    const window = getWindow()
    const options = {
      title: 'Choose a Node.js project',
      message: 'Pick the folder that contains your package.json',
      properties: ['openDirectory' as const, 'createDirectory' as const],
      buttonLabel: 'Open project'
    }
    // Passing a parent window makes the dialog sheet-modal on macOS; there just
    // isn't always a window (the picker can be the first thing shown).
    const dialogResult = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)

    if (dialogResult.canceled || dialogResult.filePaths.length === 0) {
      return {
        result: {
          ok: false,
          code: 'cancelled',
          path: null,
          message: 'No folder selected.'
        } satisfies ProjectScanResult
      }
    }

    return openProject(dialogResult.filePaths[0]!)
  })

  handle(INVOKE.projectOpenPath, (rawPath: unknown) => openProject(asAbsolutePath(rawPath)))

  handle(INVOKE.projectRescan, async (rawPath: unknown) => ({
    result: await scanProject(asAbsolutePath(rawPath), getSettings().defaultManager)
  }))

  handle(INVOKE.projectReadFile, async (rawRoot: unknown, rawFile: unknown) => {
    const root = asAbsolutePath(rawRoot, 'project path')
    const file = asPlainString(rawFile, 'file', 1024)
    const target = assertInside(root, file)
    const content = await readFile(target, 'utf8')
    // Guard against opening something enormous in a text view.
    const MAX = 512 * 1024
    return {
      content: content.length > MAX ? content.slice(0, MAX) : content,
      truncated: content.length > MAX,
      path: target
    }
  })

  handle(INVOKE.projectNodeModulesSize, async (rawPath: unknown) => ({
    size: await measureNodeModules(asAbsolutePath(rawPath))
  }))

  handle(INVOKE.recentProjectsClear, (): { settings: AppSettings } => ({
    settings: clearRecentProjects()
  }))

  handle(INVOKE.recentProjectRemove, (rawPath: unknown): { settings: AppSettings } => ({
    settings: forgetProject(asAbsolutePath(rawPath))
  }))

  /* ---------------- analysis ---------------- */

  handle(INVOKE.outdatedList, async (rawManager: unknown, rawPath: unknown) => ({
    outdated: await getOutdated(asManagerId(rawManager), asAbsolutePath(rawPath))
  }))

  handle(INVOKE.auditSummary, async (rawManager: unknown, rawPath: unknown) => ({
    audit: await getAudit(asManagerId(rawManager), asAbsolutePath(rawPath))
  }))

  handle(INVOKE.registryLookup, async (rawName: unknown) => ({
    result: await lookupPackage(asPackageSpec(rawName).replace(/@[^@/]*$/, ''))
  }))

  /* ---------------- tasks ---------------- */

  handle(INVOKE.taskRun, (rawRequest: unknown): { task: Omit<Task, 'logs'>; preview: CommandPreview } => {
    if (typeof rawRequest !== 'object' || rawRequest === null) {
      throw new ValidationError('Run request must be an object.')
    }
    const input = rawRequest as Record<string, unknown>
    const manager = asManagerId(input.manager)
    const action = asManagerAction(input.action)
    const cwd = asAbsolutePath(input.cwd, 'project path')

    const command = buildCommand(manager, action)
    if (!command.supported) {
      throw new ValidationError(command.note ?? `${manager} does not support that action.`)
    }

    const label =
      input.label === undefined ? defaultLabel(manager, action.type) : asPlainString(input.label, 'label', 120)

    const task = startTask({
      bin: command.bin,
      args: command.args,
      cwd,
      label,
      kind: taskKindFor(action),
      manager
    })

    const { logs: _logs, ...descriptor } = task
    return {
      task: descriptor,
      preview: { display: command.display, supported: true, note: command.note }
    }
  })

  handle(INVOKE.taskCancel, (rawId: unknown) => ({
    cancelled: cancelTask(asPlainString(rawId, 'task id', 64))
  }))

  handle(INVOKE.taskList, (): { tasks: Task[] } => ({ tasks: listTasks() }))

  handle(INVOKE.taskClear, () => ({ removed: clearFinishedTasks() }))
}

function defaultLabel(manager: string, type: string): string {
  const labels: Record<string, string> = {
    install: 'Install dependencies',
    add: 'Add packages',
    remove: 'Remove packages',
    update: 'Update packages',
    outdated: 'Check outdated',
    audit: 'Security audit',
    'audit-fix': 'Fix vulnerabilities',
    dedupe: 'Deduplicate tree',
    'cache-clean': 'Clean cache',
    script: 'Run script',
    custom: 'Custom command'
  }
  return `${labels[type] ?? type} · ${manager}`
}

/* ------------------------------------------------------------------ *
 * Outbound events
 * ------------------------------------------------------------------ */

/** Broadcasts to every open window; there is normally exactly one. */
export function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed()) continue
    window.webContents.send(channel, payload)
  }
}

export { EVENT }
