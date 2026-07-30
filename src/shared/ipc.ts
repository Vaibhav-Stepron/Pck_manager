/**
 * Single source of truth for IPC channel names.
 *
 * `INVOKE` channels are request/response (`ipcRenderer.invoke`).
 * `EVENT` channels are pushed from main to the renderer (`webContents.send`).
 */

export const INVOKE = {
  // system / app
  systemInfo: 'system:info',
  openExternal: 'system:open-external',
  showItemInFolder: 'system:show-item-in-folder',
  windowControl: 'window:control',
  windowState: 'window:state',

  // settings
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsReset: 'settings:reset',

  // package managers
  managersDetect: 'managers:detect',

  // project
  projectPick: 'project:pick',
  projectOpenPath: 'project:open-path',
  projectRescan: 'project:rescan',
  projectReadFile: 'project:read-file',
  projectNodeModulesSize: 'project:node-modules-size',
  recentProjectsClear: 'project:recent-clear',
  recentProjectRemove: 'project:recent-remove',

  // registry / analysis
  outdatedList: 'analysis:outdated',
  auditSummary: 'analysis:audit',
  registryLookup: 'registry:lookup',

  // tasks
  taskRun: 'task:run',
  taskCancel: 'task:cancel',
  taskList: 'task:list',
  taskClear: 'task:clear'
} as const

export const EVENT = {
  taskCreated: 'task:created',
  taskLog: 'task:log',
  taskUpdate: 'task:update',
  taskExit: 'task:exit',
  projectChanged: 'project:changed',
  settingsChanged: 'settings:changed',
  windowStateChanged: 'window:state-changed'
} as const

export type InvokeChannel = (typeof INVOKE)[keyof typeof INVOKE]
export type EventChannel = (typeof EVENT)[keyof typeof EVENT]

export type WindowCommand = 'minimize' | 'maximize' | 'unmaximize' | 'toggle-maximize' | 'close'

export interface WindowState {
  maximized: boolean
  fullscreen: boolean
  focused: boolean
  platform: NodeJS.Platform
}
