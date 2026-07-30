import { useCallback } from 'react'
import type { ManagerAction, PackageManagerId } from '@shared/types'
import { useNavStore } from '@/store/nav'
import { useProjectStore } from '@/store/project'
import { useSettingsStore } from '@/store/settings'
import { useTasksStore } from '@/store/tasks'
import { confirm } from '@/store/confirm'
import { toast } from '@/store/toast'

/**
 * Preview of what an action will run, mirroring the main process's command
 * matrix.
 *
 * This is display-only — main builds the real argv independently, so a mismatch
 * here can never change what actually executes. It exists so a confirmation
 * dialog can show the command before the user commits to it.
 */
export function describeAction(manager: PackageManagerId, action: ManagerAction): string {
  const join = (...parts: (string | string[] | undefined | false)[]): string =>
    [manager, ...parts.flatMap((part) => (part ? (Array.isArray(part) ? part : [part]) : []))].join(' ')

  switch (action.type) {
    case 'install':
      if (!action.frozen) return join('install')
      return manager === 'npm'
        ? join('ci')
        : manager === 'yarn'
          ? join('install', '--immutable')
          : manager === 'deno'
            ? join('install', '--frozen')
            : join('install', '--frozen-lockfile')

    case 'add': {
      const flags = [
        action.global && '--global',
        action.dev && (manager === 'npm' || manager === 'pnpm' ? '--save-dev' : '--dev'),
        action.optional && (manager === 'npm' || manager === 'pnpm' ? '--save-optional' : '--optional'),
        action.peer && (manager === 'npm' || manager === 'pnpm' ? '--save-peer' : '--peer'),
        action.exact && (manager === 'npm' || manager === 'pnpm' ? '--save-exact' : '--exact')
      ].filter((flag): flag is string => Boolean(flag))
      const verb = manager === 'npm' ? 'install' : 'add'
      const packages =
        manager === 'deno'
          ? action.packages.map((p) => (/^(npm|jsr|https?):/.test(p) ? p : `npm:${p}`))
          : action.packages
      return join(verb, flags, packages)
    }

    case 'remove':
      return join(manager === 'npm' ? 'uninstall' : 'remove', action.global ? '--global' : undefined, action.packages)

    case 'update': {
      const packages = action.packages ?? []
      if (manager === 'npm') {
        return action.latest && packages.length
          ? join('install', packages.map((p) => `${p}@latest`))
          : join('update', packages)
      }
      if (manager === 'yarn') return join('up', action.latest ? '--latest' : undefined, packages)
      if (manager === 'deno') return join('outdated', '--update', action.latest ? '--latest' : undefined, packages)
      return join('update', action.latest ? '--latest' : undefined, packages)
    }

    case 'audit-fix':
      return manager === 'pnpm' ? join('audit', '--fix') : join('audit', 'fix', action.force ? '--force' : undefined)

    case 'dedupe':
      return join('dedupe')

    case 'cache-clean':
      return manager === 'npm'
        ? join('cache', 'clean', '--force')
        : manager === 'pnpm'
          ? join('store', 'prune')
          : manager === 'bun'
            ? join('pm', 'cache', 'rm')
            : join('cache', 'clean')

    case 'script':
      return join(manager === 'deno' ? 'task' : 'run', action.name, action.extraArgs)

    case 'outdated':
      return join('outdated')

    case 'audit':
      return join('audit')

    case 'custom':
      return join(action.args)
  }
}

/** Actions that can throw away work or take a long time to undo. */
const DESTRUCTIVE: ManagerAction['type'][] = ['remove', 'cache-clean', 'audit-fix']

function destructiveWarning(action: ManagerAction): string | undefined {
  switch (action.type) {
    case 'remove':
      return 'This edits package.json and your lockfile, and deletes the packages from node_modules.'
    case 'cache-clean':
      return 'The next install will have to re-download everything from the registry.'
    case 'audit-fix':
      return action.type === 'audit-fix' && action.force
        ? 'With --force this can install breaking major versions of your dependencies.'
        : undefined
    default:
      return undefined
  }
}

function actionTitle(action: ManagerAction): string {
  switch (action.type) {
    case 'install':
      return action.frozen ? 'Clean install from lockfile' : 'Install dependencies'
    case 'add':
      return `Add ${action.packages.length === 1 ? action.packages[0] : `${action.packages.length} packages`}`
    case 'remove':
      return `Remove ${action.packages.length === 1 ? action.packages[0] : `${action.packages.length} packages`}`
    case 'update':
      return (action.packages?.length ?? 0) > 0 ? 'Update selected packages' : 'Update all packages'
    case 'audit-fix':
      return 'Fix vulnerabilities'
    case 'dedupe':
      return 'Deduplicate dependency tree'
    case 'cache-clean':
      return 'Clean package manager cache'
    case 'script':
      return `Run ${action.name}`
    case 'outdated':
      return 'Check for outdated packages'
    case 'audit':
      return 'Run security audit'
    case 'custom':
      return 'Run command'
  }
}

/** Dependency-mutating actions whose results should refresh the project view. */
const MUTATES_DEPENDENCIES: ManagerAction['type'][] = [
  'install',
  'add',
  'remove',
  'update',
  'audit-fix',
  'dedupe'
]

/**
 * The single entry point every page uses to run something.
 *
 * Centralising it means confirmation, the destructive-action guard, navigation to
 * the console, and the post-run rescan all behave identically no matter which
 * button was pressed.
 */
export function useRunAction(): (action: ManagerAction, options?: { silent?: boolean }) => Promise<boolean> {
  const run = useTasksStore((state) => state.run)
  const go = useNavStore((state) => state.go)

  return useCallback(
    async (action, options = {}) => {
      const { project, manager } = useProjectStore.getState()
      const { settings } = useSettingsStore.getState()

      if (!project || !manager) {
        toast.error('No project open', 'Open a project before running commands.')
        return false
      }

      const command = describeAction(manager, action)

      if (settings.confirmDestructive && DESTRUCTIVE.includes(action.type)) {
        const confirmed = await confirm({
          title: actionTitle(action),
          description: `This will run in ${project.name}.`,
          command,
          warning: destructiveWarning(action),
          confirmLabel: 'Run command',
          tone: 'danger'
        })
        if (!confirmed) return false
      }

      const taskId = await run(manager, action, project.path, actionTitle(action))
      if (!taskId) return false

      // Jump to the console so the user sees the output, unless the caller is
      // running something in the background (e.g. a refresh).
      if (!options.silent) go('tasks')

      if (settings.autoRescan && MUTATES_DEPENDENCIES.includes(action.type)) {
        // Rescan once the task settles rather than immediately — package.json and
        // node_modules only reflect the change after the manager exits.
        watchForCompletion(taskId, () => {
          void useProjectStore.getState().rescan()
        })
      }

      return true
    },
    [run, go]
  )
}

/**
 * Calls `onDone` when a task leaves the running state.
 *
 * Implemented as a store subscription rather than a promise from `run` because
 * completion arrives asynchronously over IPC, long after the invoke resolves.
 */
function watchForCompletion(taskId: string, onDone: () => void): void {
  const unsubscribe = useTasksStore.subscribe((state) => {
    const task = state.tasks.find((entry) => entry.id === taskId)
    if (!task || task.status === 'running' || task.status === 'pending') return
    unsubscribe()
    if (task.status === 'success') onDone()
  })
}
