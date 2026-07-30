import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import type {
  LogLine,
  LogStream,
  Task,
  TaskExitEvent,
  TaskLogEvent,
  TaskStatus,
  TaskUpdateEvent
} from '@shared/types'
import { childEnv, isWindows } from './env'
import { ProgressTracker, isNoise, splitChunk } from './progress-parser'

/* ------------------------------------------------------------------ *
 * Tuning
 * ------------------------------------------------------------------ */

/** Log lines are batched into one IPC message per interval to keep the UI smooth. */
const FLUSH_INTERVAL_MS = 60
/** Flush early once a burst gets this big (npm can emit thousands of lines fast). */
const FLUSH_THRESHOLD = 250
/** Lines retained in main so a renderer reload can rehydrate a running task. */
const RETAINED_LINES = 3000
/** Grace period between SIGTERM and SIGKILL when cancelling. */
const KILL_GRACE_MS = 4000

/* ------------------------------------------------------------------ *
 * Emitter wiring
 * ------------------------------------------------------------------ */

export interface TaskEmitter {
  created(task: Omit<Task, 'logs'>): void
  log(event: TaskLogEvent): void
  update(event: TaskUpdateEvent): void
  exit(event: TaskExitEvent): void
}

/** Set by the main entry point once a window exists. */
let emitter: TaskEmitter = {
  created: () => {},
  log: () => {},
  update: () => {},
  exit: () => {}
}

export function setTaskEmitter(next: TaskEmitter): void {
  emitter = next
}

/* ------------------------------------------------------------------ *
 * Internal state
 * ------------------------------------------------------------------ */

interface RunningTask {
  task: Task
  child: ChildProcess | null
  tracker: ProgressTracker
  /** Lines waiting to be flushed to the renderer. */
  pending: LogLine[]
  /** Bounded history for rehydration. */
  retained: LogLine[]
  seq: number
  timer: NodeJS.Timeout | null
  killTimer: NodeJS.Timeout | null
  /** Partial line left over from a chunk that didn't end on a newline. */
  carry: { stdout: string; stderr: string }
  cancelRequested: boolean
}

const tasks = new Map<string, RunningTask>()

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

/**
 * Node's `spawn` with `shell: true` on Windows does not escape arguments — it
 * simply joins them, so anything containing a space or a cmd metacharacter has to
 * be quoted by us first.
 */
function windowsQuote(arg: string): string {
  if (arg === '') return '""'
  if (!/[\s"^&|<>()%!]/.test(arg)) return arg
  const escaped = arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')
  return `"${escaped}"`
}

function displayCommand(bin: string, args: string[]): string {
  const printable = args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a))
  return [bin, ...printable].join(' ')
}

export interface SpawnOptions {
  bin: string
  args: string[]
  cwd: string
  label: string
  kind: Task['kind']
  manager: Task['manager']
}

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

export function startTask(options: SpawnOptions): Task {
  const id = randomUUID()
  const now = Date.now()

  const task: Task = {
    id,
    label: options.label,
    display: displayCommand(options.bin, options.args),
    bin: options.bin,
    args: options.args,
    cwd: options.cwd,
    kind: options.kind,
    manager: options.manager,
    status: 'pending',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    exitCode: null,
    signal: null,
    pid: null,
    progress: null,
    stage: 'starting',
    metrics: {
      resolved: null,
      reused: null,
      downloaded: null,
      added: null,
      removed: null,
      changed: null,
      audited: null,
      step: null,
      stepTotal: null
    },
    logs: [],
    error: null
  }

  const entry: RunningTask = {
    task,
    child: null,
    tracker: new ProgressTracker(options.manager, options.kind),
    pending: [],
    retained: [],
    seq: 0,
    timer: null,
    killTimer: null,
    carry: { stdout: '', stderr: '' },
    cancelRequested: false
  }
  tasks.set(id, entry)

  // Fail fast and legibly rather than surfacing a bare ENOENT.
  if (!existsSync(options.cwd)) {
    pushLine(entry, 'system', `Working directory does not exist: ${options.cwd}`)
    emitter.created(stripLogs(task))
    finish(entry, 'error', null, null, `Working directory does not exist: ${options.cwd}`)
    return task
  }

  pushLine(entry, 'system', `$ ${task.display}`)
  pushLine(entry, 'system', `  in ${options.cwd}`)

  let child: ChildProcess
  try {
    child = spawn(options.bin, isWindows ? options.args.map(windowsQuote) : options.args, {
      cwd: options.cwd,
      env: childEnv(),
      shell: isWindows,
      windowsHide: true,
      // A new process group lets us kill the whole tree on cancel — installers
      // fork sub-processes (node-gyp, lifecycle scripts) that would otherwise
      // survive and keep writing to a lockfile.
      detached: !isWindows,
      stdio: ['ignore', 'pipe', 'pipe']
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    pushLine(entry, 'system', `Failed to start: ${message}`)
    emitter.created(stripLogs(task))
    finish(entry, 'error', null, null, message)
    return task
  }

  entry.child = child
  task.status = 'running'
  task.startedAt = Date.now()
  task.pid = child.pid ?? null
  emitter.created(stripLogs(task))

  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => ingest(entry, 'stdout', chunk))
  child.stderr?.on('data', (chunk: string) => ingest(entry, 'stderr', chunk))

  child.on('error', (error) => {
    const hint =
      'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT'
        ? `Command not found: ${options.bin}. Check that it is installed and on your PATH.`
        : error.message
    pushLine(entry, 'system', hint)
    finish(entry, 'error', null, null, hint)
  })

  child.on('close', (code, signal) => {
    flushCarry(entry)
    const status: TaskStatus = entry.cancelRequested
      ? 'cancelled'
      : code === 0
        ? 'success'
        : 'error'
    finish(entry, status, code, signal)
  })

  return task
}

export function cancelTask(id: string): boolean {
  const entry = tasks.get(id)
  if (!entry || !entry.child || entry.task.status !== 'running') return false

  entry.cancelRequested = true
  pushLine(entry, 'system', 'Cancelling…')

  const { child } = entry
  const pid = child.pid

  try {
    if (isWindows && pid) {
      // /T kills the tree, /F forces it. cmd shims spawn a child npm process.
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
    } else if (pid) {
      // Negative pid targets the process group created by `detached: true`.
      process.kill(-pid, 'SIGTERM')
    }
  } catch {
    try {
      child.kill('SIGTERM')
    } catch {
      /* already gone */
    }
  }

  // Escalate if it ignores SIGTERM.
  entry.killTimer = setTimeout(() => {
    if (entry.task.status !== 'running') return
    pushLine(entry, 'system', 'Still running after SIGTERM — sending SIGKILL.')
    try {
      if (pid && !isWindows) process.kill(-pid, 'SIGKILL')
      else child.kill('SIGKILL')
    } catch {
      /* already gone */
    }
  }, KILL_GRACE_MS)

  return true
}

export function listTasks(): Task[] {
  return [...tasks.values()]
    .map((entry) => ({ ...entry.task, logs: entry.retained }))
    .sort((a, b) => a.createdAt - b.createdAt)
}

/** Drops finished tasks. Running tasks are kept. */
export function clearFinishedTasks(): number {
  let removed = 0
  for (const [id, entry] of tasks) {
    if (entry.task.status === 'running' || entry.task.status === 'pending') continue
    tasks.delete(id)
    removed++
  }
  return removed
}

export function hasRunningTasks(): boolean {
  return [...tasks.values()].some((e) => e.task.status === 'running')
}

/** Best-effort cleanup so we don't orphan installers when the app quits. */
export function killAllTasks(): void {
  for (const [id, entry] of tasks) {
    if (entry.task.status === 'running') cancelTask(id)
    if (entry.timer) clearTimeout(entry.timer)
    if (entry.killTimer) clearTimeout(entry.killTimer)
  }
}

/* ------------------------------------------------------------------ *
 * Streaming internals
 * ------------------------------------------------------------------ */

function stripLogs(task: Task): Omit<Task, 'logs'> {
  const { logs: _logs, ...rest } = task
  return rest
}

function pushLine(entry: RunningTask, stream: LogStream, text: string): void {
  const line: LogLine = { seq: entry.seq++, stream, text, ts: Date.now() }
  entry.pending.push(line)
  entry.retained.push(line)
  if (entry.retained.length > RETAINED_LINES) {
    entry.retained.splice(0, entry.retained.length - RETAINED_LINES)
  }
  scheduleFlush(entry)
}

/**
 * Splits a chunk into lines, carrying an unterminated tail over to the next
 * chunk so a package name never gets torn in half across two log entries.
 */
function ingest(entry: RunningTask, stream: 'stdout' | 'stderr', chunk: string): void {
  const combined = entry.carry[stream] + chunk
  const lines = splitChunk(combined)

  // The last element is either an empty string (chunk ended on a newline) or a
  // partial line we should hold onto.
  const tail = lines.pop() ?? ''
  entry.carry[stream] = tail

  for (const line of lines) {
    if (isNoise(line)) continue
    entry.tracker.feed(line)
    pushLine(entry, stream, line)
  }

  if (entry.pending.length >= FLUSH_THRESHOLD) flush(entry)
}

/** Emits whatever partial line was left when the stream closed. */
function flushCarry(entry: RunningTask): void {
  for (const stream of ['stdout', 'stderr'] as const) {
    const tail = entry.carry[stream]
    if (!tail) continue
    entry.carry[stream] = ''
    if (isNoise(tail)) continue
    entry.tracker.feed(tail)
    pushLine(entry, stream, tail)
  }
}

function scheduleFlush(entry: RunningTask): void {
  if (entry.timer) return
  entry.timer = setTimeout(() => flush(entry), FLUSH_INTERVAL_MS)
}

function flush(entry: RunningTask): void {
  if (entry.timer) {
    clearTimeout(entry.timer)
    entry.timer = null
  }

  if (entry.pending.length > 0) {
    const lines = entry.pending
    entry.pending = []
    emitter.log({ taskId: entry.task.id, lines })
  }

  const snapshot = entry.tracker.takeIfChanged()
  if (snapshot) {
    entry.task.progress = snapshot.progress
    entry.task.stage = snapshot.stage
    entry.task.metrics = snapshot.metrics
    emitter.update({
      taskId: entry.task.id,
      progress: snapshot.progress,
      stage: snapshot.stage,
      metrics: snapshot.metrics
    })
  }
}

function finish(
  entry: RunningTask,
  status: TaskStatus,
  code: number | null,
  signal: NodeJS.Signals | string | null,
  error: string | null = null
): void {
  // `error` and `close` can both fire; only the first one counts.
  if (entry.task.status !== 'running' && entry.task.status !== 'pending') return

  if (entry.killTimer) {
    clearTimeout(entry.killTimer)
    entry.killTimer = null
  }

  entry.tracker.finish(status === 'success')

  const endedAt = Date.now()
  entry.task.status = status
  entry.task.exitCode = code
  entry.task.signal = signal ?? null
  entry.task.endedAt = endedAt
  entry.task.error = error

  const summary =
    status === 'success'
      ? `Completed in ${formatDuration(entry.task.startedAt, endedAt)}`
      : status === 'cancelled'
        ? 'Cancelled'
        : error
          ? `Failed: ${error}`
          : `Exited with code ${code ?? '?'}${signal ? ` (${signal})` : ''}`
  pushLine(entry, 'system', summary)

  // Push the final snapshot and remaining lines together.
  flush(entry)

  emitter.exit({
    taskId: entry.task.id,
    status,
    exitCode: code,
    signal: entry.task.signal,
    endedAt,
    error
  })
}

function formatDuration(from: number | null, to: number): string {
  if (from === null) return '0ms'
  const ms = to - from
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return `${minutes}m ${seconds}s`
}
