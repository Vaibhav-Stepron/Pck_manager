/**
 * Types shared across the main process, the preload bridge and the renderer.
 * Nothing in here may import from `electron` or from React — it has to be
 * loadable from all three sides.
 */

/* ------------------------------------------------------------------ *
 * Package managers
 * ------------------------------------------------------------------ */

export type PackageManagerId = 'npm' | 'yarn' | 'pnpm' | 'bun' | 'deno'

export const PACKAGE_MANAGER_IDS: PackageManagerId[] = ['npm', 'yarn', 'pnpm', 'bun', 'deno']

/** A package manager as found (or not found) on this machine. */
export interface PackageManagerInfo {
  id: PackageManagerId
  /** Display name, e.g. "pnpm". */
  name: string
  /** Executable name we spawn. */
  bin: string
  /** Whether the binary resolved on the resolved PATH. */
  installed: boolean
  /** Reported version, or null when not installed / version probe failed. */
  version: string | null
  /** Absolute path to the binary when known. */
  path: string | null
  /** Lockfiles that imply this manager. */
  lockfiles: string[]
  /** Short tagline shown in the UI. */
  tagline: string
  /** Homepage, opened via the shell when the manager is missing. */
  homepage: string
  /** Command a user can copy to install the manager itself. */
  installHint: string
}

/* ------------------------------------------------------------------ *
 * Projects
 * ------------------------------------------------------------------ */

export type DependencyKind = 'prod' | 'dev' | 'peer' | 'optional'

export const DEPENDENCY_KIND_LABEL: Record<DependencyKind, string> = {
  prod: 'dependencies',
  dev: 'devDependencies',
  peer: 'peerDependencies',
  optional: 'optionalDependencies'
}

export interface DependencyEntry {
  name: string
  /** The range as written in package.json, e.g. "^19.1.0". */
  range: string
  kind: DependencyKind
  /** Resolved version read from node_modules/<name>/package.json, if present. */
  installedVersion: string | null
  /** True when the range is a link:/file:/workspace: protocol rather than a registry range. */
  local: boolean
}

export interface LockfileInfo {
  manager: PackageManagerId
  file: string
  mtime: number
  size: number
}

export interface ScriptEntry {
  name: string
  command: string
  /** True for lifecycle scripts npm runs implicitly: pre/post hooks, prepare, prepublish. */
  lifecycle: boolean
}

export interface ProjectInfo {
  /** Absolute path to the project root (the dir holding package.json). */
  path: string
  packageJsonPath: string
  name: string
  version: string | null
  description: string | null
  private: boolean
  type: 'module' | 'commonjs' | null
  license: string | null
  scripts: ScriptEntry[]
  dependencies: DependencyEntry[]
  /** Managers implied by lockfiles present in the project root. */
  detectedManagers: PackageManagerId[]
  /** Raw value of the package.json "packageManager" field, e.g. "pnpm@10.0.0". */
  packageManagerField: string | null
  /** Manager we recommend: packageManager field > single lockfile > npm. */
  suggestedManager: PackageManagerId
  lockfiles: LockfileInfo[]
  workspaces: string[] | null
  engines: Record<string, string> | null
  nodeModulesPresent: boolean
  /** Size of node_modules in bytes, null when absent or not yet measured. */
  nodeModulesSize: number | null
  gitBranch: string | null
  /** Epoch ms at which this snapshot was taken. */
  scannedAt: number
}

/** Returned by the picker when the chosen folder isn't a usable project. */
export interface ProjectScanError {
  ok: false
  code: 'cancelled' | 'no-package-json' | 'invalid-package-json' | 'unreadable'
  path: string | null
  message: string
}

export interface ProjectScanSuccess {
  ok: true
  project: ProjectInfo
}

export type ProjectScanResult = ProjectScanSuccess | ProjectScanError

export interface RecentProject {
  path: string
  name: string
  lastOpenedAt: number
  manager: PackageManagerId | null
}

/* ------------------------------------------------------------------ *
 * Outdated / audit
 * ------------------------------------------------------------------ */

export interface OutdatedEntry {
  name: string
  current: string | null
  wanted: string | null
  latest: string | null
  kind: DependencyKind
  /** How far behind latest we are, for colour-coding. */
  severity: 'major' | 'minor' | 'patch' | 'none'
}

export interface AuditSummary {
  info: number
  low: number
  moderate: number
  high: number
  critical: number
  total: number
}

export interface OutdatedResult {
  entries: OutdatedEntry[]
  /** Set when we couldn't get data — shown as an inline notice, not an error. */
  problem: string | null
  /** Raw manager output, available behind a disclosure for debugging. */
  raw: string
}

export interface AuditResult {
  summary: AuditSummary | null
  problem: string | null
  raw: string
}

/* ------------------------------------------------------------------ *
 * Tasks (running commands)
 * ------------------------------------------------------------------ */

export type TaskStatus = 'pending' | 'running' | 'success' | 'error' | 'cancelled'

export type TaskKind =
  | 'install'
  | 'add'
  | 'remove'
  | 'update'
  | 'outdated'
  | 'audit'
  | 'audit-fix'
  | 'dedupe'
  | 'cache-clean'
  | 'script'
  | 'custom'
  | 'version-probe'

export type LogStream = 'stdout' | 'stderr' | 'system'

export interface LogLine {
  /** Monotonic per-task sequence number. */
  seq: number
  stream: LogStream
  text: string
  ts: number
}

/** A phase we inferred from the manager's output, used for the stepper UI. */
export type TaskStage =
  | 'starting'
  | 'resolving'
  | 'fetching'
  | 'linking'
  | 'building'
  | 'auditing'
  | 'finalizing'
  | 'done'

export const TASK_STAGES: TaskStage[] = [
  'starting',
  'resolving',
  'fetching',
  'linking',
  'building',
  'auditing',
  'finalizing',
  'done'
]

/** Live counters scraped out of manager output, all optional. */
export interface TaskMetrics {
  resolved: number | null
  reused: number | null
  downloaded: number | null
  added: number | null
  removed: number | null
  changed: number | null
  audited: number | null
  /** Yarn-style "[2/4]" step counter. */
  step: number | null
  stepTotal: number | null
}

export interface TaskDescriptor {
  id: string
  label: string
  /** Human-readable command line, e.g. "pnpm install --frozen-lockfile". */
  display: string
  bin: string
  args: string[]
  cwd: string
  kind: TaskKind
  manager: PackageManagerId | null
}

export interface Task extends TaskDescriptor {
  status: TaskStatus
  createdAt: number
  startedAt: number | null
  endedAt: number | null
  exitCode: number | null
  signal: string | null
  pid: number | null
  /** 0..1 heuristic, or null when we can't estimate. */
  progress: number | null
  stage: TaskStage
  metrics: TaskMetrics
  /** Populated in the renderer store; main sends lines incrementally. */
  logs: LogLine[]
  /** Set when the spawn itself failed (ENOENT etc). */
  error: string | null
}

/** Request payload for running an arbitrary managed command. */
export interface RunRequest {
  manager: PackageManagerId | null
  /** Explicit binary; when omitted we use the manager's bin. */
  bin?: string
  args: string[]
  cwd: string
  kind: TaskKind
  label: string
}

/* ------------------------------------------------------------------ *
 * Manager actions
 * ------------------------------------------------------------------ */

/**
 * A manager-agnostic description of what the user wants to do. The renderer only
 * ever sends one of these; the main process turns it into an actual argv via
 * `buildCommand`. Keeping the translation in main means the renderer never gets
 * to name a binary or a flag, so a bug (or an injected string) in the UI can't
 * turn into arbitrary command execution.
 */
export type ManagerAction =
  | { type: 'install'; frozen?: boolean }
  | {
      type: 'add'
      packages: string[]
      dev?: boolean
      exact?: boolean
      global?: boolean
      optional?: boolean
      peer?: boolean
    }
  | { type: 'remove'; packages: string[]; global?: boolean }
  | { type: 'update'; packages?: string[]; latest?: boolean }
  | { type: 'outdated'; json?: boolean }
  | { type: 'audit'; json?: boolean }
  | { type: 'audit-fix'; force?: boolean }
  | { type: 'dedupe' }
  | { type: 'cache-clean' }
  | { type: 'script'; name: string; extraArgs?: string[] }
  | { type: 'custom'; args: string[] }

/** What the renderer sends to start a task. */
export interface RunActionRequest {
  manager: PackageManagerId
  action: ManagerAction
  cwd: string
  /** Optional override for the label shown in the task list. */
  label?: string
}

/** Preview of the command an action will produce, for the confirm dialog. */
export interface CommandPreview {
  display: string
  supported: boolean
  note?: string
}

/* ------------------------------------------------------------------ *
 * Streamed task events (main -> renderer)
 * ------------------------------------------------------------------ */

export interface TaskCreatedEvent {
  task: Omit<Task, 'logs'>
}

export interface TaskLogEvent {
  taskId: string
  lines: LogLine[]
}

export interface TaskUpdateEvent {
  taskId: string
  progress: number | null
  stage: TaskStage
  metrics: TaskMetrics
}

export interface TaskExitEvent {
  taskId: string
  status: TaskStatus
  exitCode: number | null
  signal: string | null
  endedAt: number
  error: string | null
}

/* ------------------------------------------------------------------ *
 * Settings
 * ------------------------------------------------------------------ */

export type ThemeMode = 'dark' | 'light' | 'system'

export interface AppSettings {
  theme: ThemeMode
  /** Manager used when the project doesn't pin one. */
  defaultManager: PackageManagerId
  /** Respect prefers-reduced-motion / disable GSAP timelines. */
  reducedMotion: boolean
  /** Keep completed tasks in the task list instead of auto-clearing. */
  keepFinishedTasks: boolean
  /** Max log lines retained per task in the renderer. */
  logBufferSize: number
  /** Confirm before destructive commands (remove, cache clean, audit fix --force). */
  confirmDestructive: boolean
  /** Automatically re-scan the project after a task that mutates deps. */
  autoRescan: boolean
  fontScale: number
  recentProjects: RecentProject[]
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultManager: 'npm',
  reducedMotion: false,
  keepFinishedTasks: true,
  logBufferSize: 5000,
  confirmDestructive: true,
  autoRescan: true,
  fontScale: 1,
  recentProjects: []
}

/* ------------------------------------------------------------------ *
 * Misc
 * ------------------------------------------------------------------ */

export interface SystemInfo {
  platform: NodeJS.Platform
  arch: string
  nodeVersion: string
  electronVersion: string
  chromeVersion: string
  appVersion: string
  homedir: string
  /** PATH we resolved from the user's login shell. */
  resolvedPath: string
}

export interface RegistryPackage {
  name: string
  description: string | null
  version: string | null
  homepage: string | null
  license: string | null
  weeklyDownloads: number | null
  versions: string[]
}
