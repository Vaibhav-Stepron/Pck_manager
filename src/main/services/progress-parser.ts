import type { PackageManagerId, TaskKind, TaskMetrics, TaskStage } from '@shared/types'

/* ------------------------------------------------------------------ *
 * Text hygiene
 * ------------------------------------------------------------------ */

const ANSI =
  // eslint-disable-next-line no-control-regex
  /\u001b\[[0-9;?]*[ -\/]*[@-~]|\u001b\][\s\S]*?(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g

export function stripAnsi(input: string): string {
  return input.replace(ANSI, '')
}

/** Spinner glyphs and box-drawing characters managers use for live redraws. */
const DECORATION = /^[\s\u2800-\u28ff\u2500-\u257f|\/\\-]+$/

/**
 * Splits a raw chunk into display lines.
 *
 * Managers use `\r` to redraw a status line in place. We treat `\r` as a line
 * break so each redraw becomes its own parseable line, then let the caller
 * collapse them — this is why `--reporter=append-only` and `NO_COLOR` matter.
 */
export function splitChunk(chunk: string): string[] {
  return stripAnsi(chunk)
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/\s+$/, ''))
}

export function isNoise(line: string): boolean {
  if (line.trim() === '') return false // empty lines are kept, just collapsed later
  return DECORATION.test(line)
}

/* ------------------------------------------------------------------ *
 * Stage model
 * ------------------------------------------------------------------ */

/**
 * Each stage owns a slice of the 0..1 bar. Within a stage we interpolate when we
 * have a real fraction (e.g. pnpm's added/total), otherwise we park at the
 * stage's floor. Progress is clamped to be monotonic — a bar that goes backwards
 * reads as a bug even when the underlying numbers legitimately do.
 */
const STAGE_RANGE: Record<TaskStage, [number, number]> = {
  starting: [0.0, 0.04],
  resolving: [0.04, 0.34],
  fetching: [0.34, 0.7],
  linking: [0.7, 0.9],
  building: [0.9, 0.95],
  auditing: [0.95, 0.98],
  finalizing: [0.98, 0.995],
  done: [1.0, 1.0]
}

function emptyMetrics(): TaskMetrics {
  return {
    resolved: null,
    reused: null,
    downloaded: null,
    added: null,
    removed: null,
    changed: null,
    audited: null,
    step: null,
    stepTotal: null
  }
}

function toInt(value: string | undefined): number | null {
  if (value === undefined) return null
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) ? n : null
}

/* ------------------------------------------------------------------ *
 * Tracker
 * ------------------------------------------------------------------ */

export interface ProgressSnapshot {
  stage: TaskStage
  progress: number | null
  metrics: TaskMetrics
}

/**
 * Stateful, per-task parser. Feed it every output line; read `snapshot()` to get
 * the current stage, bar position and counters.
 *
 * Progress is intentionally `null` (i.e. "render an indeterminate bar") for
 * commands where we genuinely cannot know a fraction — arbitrary scripts, and
 * npm installs, which report no total. Faking a fraction there would be lying to
 * the user about how far along their build is.
 */
export class ProgressTracker {
  private stage: TaskStage = 'starting'
  private progress: number | null = null
  private metrics: TaskMetrics = emptyMetrics()

  /** Total packages the manager told us it intends to add, when it says so. */
  private target: number | null = null
  private dirty = false

  constructor(
    private readonly manager: PackageManagerId | null,
    private readonly kind: TaskKind
  ) {}

  /** True when the command has a meaningful multi-phase progress model. */
  private get isInstallLike(): boolean {
    return (
      this.kind === 'install' ||
      this.kind === 'add' ||
      this.kind === 'remove' ||
      this.kind === 'update' ||
      this.kind === 'dedupe' ||
      this.kind === 'audit-fix'
    )
  }

  feed(line: string): void {
    const text = line.trim()
    if (!text) return

    if (this.isInstallLike) {
      switch (this.manager) {
        case 'pnpm':
          this.feedPnpm(text)
          break
        case 'yarn':
          this.feedYarn(text)
          break
        case 'bun':
          this.feedBun(text)
          break
        case 'npm':
          this.feedNpm(text)
          break
        case 'deno':
          this.feedDeno(text)
          break
        default:
          break
      }
    }

    this.feedShared(text)
    this.recompute()
  }

  /* ---------------- per-manager parsing ---------------- */

  // Progress: resolved 1042, reused 1001, downloaded 41, added 1042, done
  // Packages: +1042
  // Done in 4.2s
  private feedPnpm(text: string): void {
    const progressLine =
      /Progress:\s*resolved\s+(\d+)(?:,\s*reused\s+(\d+))?(?:,\s*downloaded\s+(\d+))?(?:,\s*added\s+(\d+))?/i.exec(
        text
      )
    if (progressLine) {
      this.set('resolved', toInt(progressLine[1]))
      this.set('reused', toInt(progressLine[2]))
      this.set('downloaded', toInt(progressLine[3]))
      this.set('added', toInt(progressLine[4]))
      const done = /,\s*done\s*$/i.test(text)
      this.enter(done ? 'linking' : this.metrics.added ? 'fetching' : 'resolving')
      return
    }

    const packages = /^Packages:\s*(?:\+(\d+))?\s*(?:-(\d+))?/i.exec(text)
    if (packages) {
      this.target = toInt(packages[1])
      this.set('removed', toInt(packages[2]))
      this.enter('resolving')
      return
    }

    if (/Lockfile is up to date|resolution step is skipped/i.test(text)) this.enter('fetching')
    if (/^Already up to date/i.test(text)) this.enter('done')
    if (/^Done in\s/i.test(text)) this.enter('done')
    if (/node_modules\/\.pnpm|Creating virtual store/i.test(text)) this.enter('linking')
    if (/^(dependencies|devDependencies):/i.test(text)) this.enter('finalizing')
  }

  // Yarn 1:  [2/4] Fetching packages...
  // Yarn 2+: ➤ YN0000: ┌ Fetch step
  private feedYarn(text: string): void {
    const classic = /^\[(\d+)\/(\d+)\]\s*(.+?)\.{0,3}$/.exec(text)
    if (classic) {
      this.set('step', toInt(classic[1]))
      this.set('stepTotal', toInt(classic[2]))
      const label = (classic[3] ?? '').toLowerCase()
      if (label.includes('resolv')) this.enter('resolving')
      else if (label.includes('fetch')) this.enter('fetching')
      else if (label.includes('link')) this.enter('linking')
      else if (label.includes('build')) this.enter('building')
      return
    }

    if (/Resolution step/i.test(text)) this.enter('resolving')
    else if (/Fetch step/i.test(text)) this.enter('fetching')
    else if (/Link step/i.test(text)) this.enter('linking')
    else if (/Post-resolution validation|Completed in/i.test(text)) this.enter('finalizing')

    if (/^success Saved lockfile/i.test(text)) this.enter('finalizing')
    if (/^(success )?Done in\s|^➤.*Done in\s/i.test(text)) this.enter('done')

    const saved = /^success Saved (\d+) new dependenc/i.exec(text)
    if (saved) this.set('added', toInt(saved[1]))
  }

  // bun add v1.3.9
  // Resolving dependencies
  // Resolved, downloaded and extracted [142]
  // 142 packages installed [1.20s]
  private feedBun(text: string): void {
    if (/^Resolving dependencies/i.test(text)) {
      this.enter('resolving')
      return
    }
    const extracted = /Resolved,\s*downloaded and extracted\s*\[(\d+)\]/i.exec(text)
    if (extracted) {
      this.set('downloaded', toInt(extracted[1]))
      this.enter('fetching')
      return
    }
    if (/^Saved lockfile/i.test(text)) {
      this.enter('finalizing')
      return
    }
    const installed = /^(\d+)\s+packages?\s+installed/i.exec(text)
    if (installed) {
      this.set('added', toInt(installed[1]))
      this.enter('done')
      return
    }
    const removed = /^(\d+)\s+packages?\s+removed/i.exec(text)
    if (removed) {
      this.set('removed', toInt(removed[1]))
      this.enter('done')
    }
    if (/^\+\s\S+@/.test(text)) this.enter('linking')
  }

  // npm is deliberately quiet with progress disabled, so we lean on the http
  // fetch log (when the user raised loglevel) and the final summary line.
  private feedNpm(text: string): void {
    if (/^npm (http|verb) fetch/i.test(text)) {
      this.set('downloaded', (this.metrics.downloaded ?? 0) + 1)
      this.enter('fetching')
      return
    }
    if (/^npm (info|verb) reify/i.test(text) || /reify:/i.test(text)) {
      this.enter('linking')
      return
    }
    if (/^npm warn deprecated/i.test(text)) return

    // npm packs several counters onto one summary line — "added 142 packages,
    // and audited 143 packages in 3s" — so record every counter present before
    // deciding the stage, rather than returning on the first match.
    const audited = /audited\s+(\d+)\s+packages?/i.exec(text)
    if (audited) this.set('audited', toInt(audited[1]))

    const summary = /\b(added|changed|removed)\s+(\d+)\s+packages?/gi
    let match: RegExpExecArray | null
    let sawSummary = false
    while ((match = summary.exec(text)) !== null) {
      sawSummary = true
      const verb = (match[1] ?? '').toLowerCase()
      const count = toInt(match[2])
      if (verb === 'added') this.set('added', count)
      else if (verb === 'changed') this.set('changed', count)
      else this.set('removed', count)
    }

    // The summary line, or a bare "up to date", is the only reliable completion
    // signal npm gives us.
    if (sawSummary || /^up to date/i.test(text)) {
      this.enter('done')
      return
    }
    if (audited) this.enter('auditing')
  }

  // Download https://registry.npmjs.org/react
  // Initialize npm:react@19.2.0
  private feedDeno(text: string): void {
    if (/^Download\s+https?:/i.test(text)) {
      this.set('downloaded', (this.metrics.downloaded ?? 0) + 1)
      this.enter('fetching')
      return
    }
    if (/^Initialize\s/i.test(text)) {
      this.set('added', (this.metrics.added ?? 0) + 1)
      this.enter('linking')
      return
    }
    if (/^Add\s+(npm|jsr):/i.test(text)) this.enter('finalizing')
  }

  /** Patterns that mean the same thing regardless of manager. */
  private feedShared(text: string): void {
    if (/\bnode-gyp\b|gyp info|Building fresh packages|prebuild-install/i.test(text)) {
      this.enter('building')
    }
    if (/vulnerabilit(y|ies)|found \d+ vulnerabilit/i.test(text)) {
      this.enter('auditing')
    }
  }

  /* ---------------- state helpers ---------------- */

  private set<K extends keyof TaskMetrics>(key: K, value: TaskMetrics[K]): void {
    if (value === null || this.metrics[key] === value) return
    this.metrics = { ...this.metrics, [key]: value }
    this.dirty = true
  }

  /** Stages only ever move forward. */
  private enter(stage: TaskStage): void {
    if (STAGE_RANGE[stage][0] < STAGE_RANGE[this.stage][0]) return
    if (stage === this.stage) return
    this.stage = stage
    this.dirty = true
  }

  private recompute(): void {
    const [floor, ceil] = STAGE_RANGE[this.stage]
    let value = floor

    if (this.stage === 'done') {
      value = 1
    } else if (this.metrics.step !== null && this.metrics.stepTotal) {
      // Yarn classic gives us an exact step counter — trust it.
      value = Math.min(1, this.metrics.step / this.metrics.stepTotal)
    } else {
      const total = this.target ?? this.metrics.resolved
      const doneCount =
        this.stage === 'fetching'
          ? (this.metrics.downloaded ?? 0) + (this.metrics.reused ?? 0)
          : this.metrics.added
      if (total && total > 0 && doneCount !== null) {
        const fraction = Math.max(0, Math.min(1, doneCount / total))
        value = floor + (ceil - floor) * fraction
      }
    }

    // Indeterminate: install-like commands with nothing to measure yet, and
    // every non-install command, report null so the UI animates a pulse.
    const measurable =
      this.stage === 'done' ||
      this.metrics.step !== null ||
      this.target !== null ||
      this.metrics.resolved !== null

    const next = this.isInstallLike && measurable ? Math.max(this.progress ?? 0, value) : null

    if (next !== this.progress) {
      this.progress = next
      this.dirty = true
    }
  }

  /** Called when the process exits so the bar lands on a definite state. */
  finish(success: boolean): void {
    if (success) {
      this.stage = 'done'
      if (this.isInstallLike) this.progress = 1
    }
    this.dirty = true
  }

  /** Returns the snapshot only if something changed since the last read. */
  takeIfChanged(): ProgressSnapshot | null {
    if (!this.dirty) return null
    this.dirty = false
    return this.snapshot()
  }

  snapshot(): ProgressSnapshot {
    return { stage: this.stage, progress: this.progress, metrics: { ...this.metrics } }
  }
}
