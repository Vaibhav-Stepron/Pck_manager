import { create } from 'zustand'
import type { LogLine, ManagerAction, PackageManagerId, Task } from '@shared/types'
import { useSettingsStore } from './settings'

interface TasksState {
  /** Newest last, matching the order commands were started in. */
  tasks: Task[]
  /** Task whose output is expanded in the dock / console page. */
  activeTaskId: string | null
  /** Set when starting a task failed before it produced any output. */
  lastError: string | null

  run: (manager: PackageManagerId, action: ManagerAction, cwd: string, label?: string) => Promise<string | null>
  cancel: (id: string) => Promise<void>
  clearFinished: () => Promise<void>
  setActive: (id: string | null) => void
  hydrate: () => Promise<void>
  dismissError: () => void
}

/** Applies a partial update to one task without touching the others' identity. */
function patchTask(tasks: Task[], id: string, patch: Partial<Task>): Task[] {
  let changed = false
  const next = tasks.map((task) => {
    if (task.id !== id) return task
    changed = true
    return { ...task, ...patch }
  })
  return changed ? next : tasks
}

export const useTasksStore = create<TasksState>((set) => ({
  tasks: [],
  activeTaskId: null,
  lastError: null,

  run: async (manager, action, cwd, label) => {
    try {
      const { task } = await window.pkgpilot.tasks.run({ manager, action, cwd, label })
      // The `task:created` event usually arrives first and already inserted it;
      // this is the fallback for the (rare) case the reply wins the race.
      set((state) =>
        state.tasks.some((t) => t.id === task.id)
          ? { activeTaskId: task.id }
          : { tasks: [...state.tasks, { ...task, logs: [] }], activeTaskId: task.id }
      )
      return task.id
    } catch (error) {
      set({ lastError: error instanceof Error ? error.message : String(error) })
      return null
    }
  },

  cancel: async (id) => {
    try {
      await window.pkgpilot.tasks.cancel(id)
    } catch (error) {
      set({ lastError: error instanceof Error ? error.message : String(error) })
    }
  },

  clearFinished: async () => {
    await window.pkgpilot.tasks.clearFinished()
    set((state) => {
      const remaining = state.tasks.filter((t) => t.status === 'running' || t.status === 'pending')
      return {
        tasks: remaining,
        activeTaskId: remaining.some((t) => t.id === state.activeTaskId)
          ? state.activeTaskId
          : (remaining[remaining.length - 1]?.id ?? null)
      }
    })
  },

  setActive: (id) => set({ activeTaskId: id }),

  dismissError: () => set({ lastError: null }),

  hydrate: async () => {
    // Main retains a bounded log history, so a renderer reload during a long
    // install reattaches to it instead of showing an empty console.
    const tasks = await window.pkgpilot.tasks.list()
    set((state) => ({
      tasks,
      activeTaskId: state.activeTaskId ?? tasks[tasks.length - 1]?.id ?? null
    }))
  }
}))

/**
 * Wires the main-process task events into the store.
 *
 * Called once from the app root. Returns a disposer so React StrictMode's
 * double-mount doesn't leave two sets of listeners appending every log line
 * twice.
 */
export function initTaskBridge(): () => void {
  const api = window.pkgpilot.tasks

  const disposers = [
    api.onCreated(({ task }) => {
      useTasksStore.setState((state) =>
        state.tasks.some((t) => t.id === task.id)
          ? state
          : { tasks: [...state.tasks, { ...task, logs: [] }], activeTaskId: task.id }
      )
    }),

    api.onLog(({ taskId, lines }) => {
      const limit = useSettingsStore.getState().settings.logBufferSize
      useTasksStore.setState((state) => ({
        tasks: state.tasks.map((task) => {
          if (task.id !== taskId) return task
          const merged = appendLines(task.logs, lines, limit)
          return merged === task.logs ? task : { ...task, logs: merged }
        })
      }))
    }),

    api.onUpdate(({ taskId, progress, stage, metrics }) => {
      useTasksStore.setState((state) => ({
        tasks: patchTask(state.tasks, taskId, { progress, stage, metrics })
      }))
    }),

    api.onExit(({ taskId, status, exitCode, signal, endedAt, error }) => {
      useTasksStore.setState((state) => ({
        tasks: patchTask(state.tasks, taskId, { status, exitCode, signal, endedAt, error })
      }))
    })
  ]

  return () => {
    for (const dispose of disposers) dispose()
  }
}

/**
 * Appends a batch of lines, dropping the oldest once the buffer is full.
 *
 * The batch can contain lines we've already seen if a hydrate raced an event, so
 * anything at or below the last known sequence number is skipped — otherwise a
 * reload mid-install would duplicate the visible output.
 */
function appendLines(existing: LogLine[], incoming: LogLine[], limit: number): LogLine[] {
  const lastSeq = existing.length > 0 ? (existing[existing.length - 1]?.seq ?? -1) : -1
  const fresh = incoming.filter((line) => line.seq > lastSeq)
  if (fresh.length === 0) return existing

  const combined = existing.concat(fresh)
  return combined.length > limit ? combined.slice(combined.length - limit) : combined
}

/* ------------------------------------------------------------------ *
 * Selectors
 * ------------------------------------------------------------------ */

export function useActiveTask(): Task | null {
  return useTasksStore((state) => state.tasks.find((t) => t.id === state.activeTaskId) ?? null)
}

export function useRunningCount(): number {
  return useTasksStore((state) => state.tasks.filter((t) => t.status === 'running').length)
}

/** True when any task is running — used to disable conflicting actions. */
export function useIsBusy(): boolean {
  return useRunningCount() > 0
}
