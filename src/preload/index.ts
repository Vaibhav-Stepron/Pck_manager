import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { EVENT, INVOKE, type WindowCommand, type WindowState } from '@shared/ipc'
import type {
  AppSettings,
  PackageManagerInfo,
  ProjectScanResult,
  RegistryPackage,
  RunActionRequest,
  SystemInfo,
  Task,
  TaskCreatedEvent,
  TaskExitEvent,
  TaskLogEvent,
  TaskUpdateEvent
} from '@shared/types'

/* ------------------------------------------------------------------ *
 * Result unwrapping
 * ------------------------------------------------------------------ */

interface Failure {
  ok: false
  error: string
  expected: boolean
}

/** Thrown in the renderer when a handler reports a problem. */
export class BridgeError extends Error {
  readonly expected: boolean
  constructor(message: string, expected: boolean) {
    super(message)
    this.name = 'BridgeError'
    this.expected = expected
  }
}

/**
 * Main returns `{ ok, ...payload }`. This turns a failure into a thrown
 * BridgeError so callers can use plain try/catch, and returns the payload
 * directly on success.
 */
async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const response = (await ipcRenderer.invoke(channel, ...args)) as ({ ok: true } & T) | Failure
  if (response && response.ok === false) {
    const failure = response as Failure
    throw new BridgeError(failure.error, failure.expected)
  }
  const { ok: _ok, ...payload } = response as { ok: true } & Record<string, unknown>
  return payload as T
}

/**
 * Subscribes to a pushed event and returns an unsubscribe function.
 *
 * Returning the disposer matters: React effects mount and unmount constantly in
 * dev with StrictMode, and without it every remount would stack another listener
 * on the same channel and the log view would show each line N times.
 */
function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, wrapped)
  return () => {
    ipcRenderer.removeListener(channel, wrapped)
  }
}

/* ------------------------------------------------------------------ *
 * API surface
 * ------------------------------------------------------------------ */

const api = {
  system: {
    info: () => call<{ info: SystemInfo }>(INVOKE.systemInfo).then((r) => r.info),
    openExternal: (url: string) => call<Record<string, never>>(INVOKE.openExternal, url),
    showItemInFolder: (path: string) => call<Record<string, never>>(INVOKE.showItemInFolder, path)
  },

  window: {
    control: (command: WindowCommand) => call<Record<string, never>>(INVOKE.windowControl, command),
    state: () => call<{ state: WindowState }>(INVOKE.windowState).then((r) => r.state),
    onStateChanged: (listener: (state: WindowState) => void) =>
      subscribe<WindowState>(EVENT.windowStateChanged, listener)
  },

  settings: {
    get: () => call<{ settings: AppSettings }>(INVOKE.settingsGet).then((r) => r.settings),
    set: (patch: Partial<AppSettings>) =>
      call<{ settings: AppSettings }>(INVOKE.settingsSet, patch).then((r) => r.settings),
    reset: () => call<{ settings: AppSettings }>(INVOKE.settingsReset).then((r) => r.settings),
    onChanged: (listener: (settings: AppSettings) => void) =>
      subscribe<{ settings: AppSettings }>(EVENT.settingsChanged, (payload) => listener(payload.settings))
  },

  managers: {
    detect: (force = false) =>
      call<{ managers: PackageManagerInfo[] }>(INVOKE.managersDetect, force).then((r) => r.managers)
  },

  project: {
    pick: () => call<{ result: ProjectScanResult }>(INVOKE.projectPick).then((r) => r.result),
    open: (path: string) =>
      call<{ result: ProjectScanResult }>(INVOKE.projectOpenPath, path).then((r) => r.result),
    rescan: (path: string) =>
      call<{ result: ProjectScanResult }>(INVOKE.projectRescan, path).then((r) => r.result),
    readFile: (root: string, file: string) =>
      call<{ content: string; truncated: boolean; path: string }>(INVOKE.projectReadFile, root, file),
    nodeModulesSize: (path: string) =>
      call<{ size: number | null }>(INVOKE.projectNodeModulesSize, path).then((r) => r.size),
    clearRecent: () =>
      call<{ settings: AppSettings }>(INVOKE.recentProjectsClear).then((r) => r.settings),
    removeRecent: (path: string) =>
      call<{ settings: AppSettings }>(INVOKE.recentProjectRemove, path).then((r) => r.settings)
  },

  analysis: {
    outdated: (manager: string, path: string) =>
      call<{
        outdated: { entries: unknown[]; problem: string | null; raw: string }
      }>(INVOKE.outdatedList, manager, path).then((r) => r.outdated),
    audit: (manager: string, path: string) =>
      call<{
        audit: { summary: unknown; problem: string | null; raw: string }
      }>(INVOKE.auditSummary, manager, path).then((r) => r.audit),
    lookup: (name: string) =>
      call<{ result: RegistryPackage | null }>(INVOKE.registryLookup, name).then((r) => r.result)
  },

  tasks: {
    run: (request: RunActionRequest) =>
      call<{ task: Omit<Task, 'logs'>; preview: { display: string } }>(INVOKE.taskRun, request),
    cancel: (id: string) => call<{ cancelled: boolean }>(INVOKE.taskCancel, id).then((r) => r.cancelled),
    list: () => call<{ tasks: Task[] }>(INVOKE.taskList).then((r) => r.tasks),
    clearFinished: () => call<{ removed: number }>(INVOKE.taskClear).then((r) => r.removed),

    onCreated: (listener: (event: TaskCreatedEvent) => void) =>
      subscribe<TaskCreatedEvent>(EVENT.taskCreated, listener),
    onLog: (listener: (event: TaskLogEvent) => void) => subscribe<TaskLogEvent>(EVENT.taskLog, listener),
    onUpdate: (listener: (event: TaskUpdateEvent) => void) =>
      subscribe<TaskUpdateEvent>(EVENT.taskUpdate, listener),
    onExit: (listener: (event: TaskExitEvent) => void) => subscribe<TaskExitEvent>(EVENT.taskExit, listener)
  }
} as const

export type PkgPilotApi = typeof api

// contextIsolation is on, so this is the only channel between the two worlds.
contextBridge.exposeInMainWorld('pkgpilot', api)
