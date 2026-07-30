import { execFile } from 'node:child_process'
import type {
  AuditResult,
  AuditSummary,
  DependencyKind,
  OutdatedEntry,
  OutdatedResult,
  PackageManagerId,
  RegistryPackage
} from '@shared/types'
import { childEnv, isWindows } from './env'
import { buildCommand } from './package-managers'
import { stripAnsi } from './progress-parser'

/* ------------------------------------------------------------------ *
 * Command capture
 * ------------------------------------------------------------------ */

interface CaptureResult {
  code: number | null
  stdout: string
  stderr: string
  failedToStart: boolean
}

/**
 * Runs a command and captures its output.
 *
 * Unlike the task runner this is silent — it backs the Dashboard's data cards, so
 * we don't want an entry in the task list every time the user opens a page.
 *
 * A non-zero exit is NOT treated as failure by callers: `npm outdated` exits 1
 * precisely when it finds outdated packages, which is the case we care about.
 */
function capture(bin: string, args: string[], cwd: string, timeout = 90_000): Promise<CaptureResult> {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      {
        cwd,
        timeout,
        encoding: 'utf8',
        env: childEnv(),
        shell: isWindows,
        windowsHide: true,
        maxBuffer: 32 * 1024 * 1024
      },
      (error, stdout, stderr) => {
        const errno = error as NodeJS.ErrnoException | null
        resolve({
          code: errno && typeof errno.code === 'number' ? errno.code : error ? 1 : 0,
          stdout: stripAnsi(stdout ?? ''),
          stderr: stripAnsi(stderr ?? ''),
          failedToStart: errno?.code === 'ENOENT'
        })
      }
    )
  })
}

/** Managers sometimes print a banner before the JSON; grab the first JSON value. */
function extractJson(text: string): unknown {
  const trimmed = text.trim()
  if (!trimmed) return null

  try {
    return JSON.parse(trimmed)
  } catch {
    /* fall through to brace scanning */
  }

  const start = trimmed.search(/[[{]/)
  if (start === -1) return null

  const open = trimmed[start]
  const close = open === '{' ? '}' : ']'
  let depth = 0
  let inString = false
  let escaped = false

  for (let i = start; i < trimmed.length; i++) {
    const char = trimmed[i]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === open) depth++
    else if (char === close) {
      depth--
      if (depth === 0) {
        try {
          return JSON.parse(trimmed.slice(start, i + 1))
        } catch {
          return null
        }
      }
    }
  }
  return null
}

/** Yarn classic emits newline-delimited JSON objects. */
function parseNdjson(text: string): unknown[] {
  const out: unknown[] = []
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) continue
    try {
      out.push(JSON.parse(trimmed))
    } catch {
      /* partial line */
    }
  }
  return out
}

/* ------------------------------------------------------------------ *
 * Version comparison
 * ------------------------------------------------------------------ */

/** Parses a bare version into [major, minor, patch]; null when unparseable. */
function parseVersion(value: string | null): [number, number, number] | null {
  if (!value) return null
  const match = /^[^\d]*(\d+)\.(\d+)\.(\d+)/.exec(value.trim())
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export function classifySeverity(
  current: string | null,
  latest: string | null
): OutdatedEntry['severity'] {
  const a = parseVersion(current)
  const b = parseVersion(latest)
  if (!a || !b) return 'none'
  if (b[0] > a[0]) return 'major'
  if (b[0] === a[0] && b[1] > a[1]) return 'minor'
  if (b[0] === a[0] && b[1] === a[1] && b[2] > a[2]) return 'patch'
  return 'none'
}

function normalizeKind(raw: unknown): DependencyKind {
  const text = typeof raw === 'string' ? raw.toLowerCase() : ''
  if (text.includes('dev')) return 'dev'
  if (text.includes('peer')) return 'peer'
  if (text.includes('optional')) return 'optional'
  return 'prod'
}

function asVersionString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/* ------------------------------------------------------------------ *
 * Outdated
 * ------------------------------------------------------------------ */

/** npm/pnpm shape: `{ "<name>": { current, wanted, latest, type } }`. */
function parseKeyedOutdated(value: unknown): OutdatedEntry[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return []
  const out: OutdatedEntry[] = []

  for (const [name, rawInfo] of Object.entries(value as Record<string, unknown>)) {
    // npm reports an array when several dependents want different versions.
    const infos = Array.isArray(rawInfo) ? rawInfo : [rawInfo]
    const info = infos[0]
    if (typeof info !== 'object' || info === null) continue

    const record = info as Record<string, unknown>
    const current = asVersionString(record.current)
    const latest = asVersionString(record.latest)

    out.push({
      name,
      current,
      wanted: asVersionString(record.wanted),
      latest,
      kind: normalizeKind(record.type ?? record.dependencyType),
      severity: classifySeverity(current, latest)
    })
  }
  return out
}

/** Yarn classic: `{"type":"table","data":{"head":[...],"body":[[...]]}}`. */
function parseYarnOutdated(text: string): OutdatedEntry[] {
  for (const message of parseNdjson(text)) {
    const envelope = message as { type?: unknown; data?: unknown }
    if (envelope.type !== 'table') continue
    const data = envelope.data as { body?: unknown } | undefined
    if (!Array.isArray(data?.body)) continue

    return data.body
      .filter((row): row is string[] => Array.isArray(row))
      .map((row) => {
        const [name, current, wanted, latest, , kind] = row
        return {
          name: name ?? '',
          current: asVersionString(current),
          wanted: asVersionString(wanted),
          latest: asVersionString(latest),
          kind: normalizeKind(kind),
          severity: classifySeverity(asVersionString(current), asVersionString(latest))
        }
      })
      .filter((entry) => entry.name !== '')
  }
  return []
}

/**
 * Bun and Deno print a box-drawing table with no JSON option, so we parse the
 * table. Columns are Package | Current | Update | Latest.
 */
function parseTableOutdated(text: string): OutdatedEntry[] {
  const out: OutdatedEntry[] = []

  for (const line of text.split(/\r?\n/)) {
    if (!line.includes('│') && !line.includes('|')) continue
    const cells = line
      .split(/[│|]/)
      .map((cell) => cell.trim())
      .filter((cell) => cell !== '')
    if (cells.length < 3) continue

    const [name, current, ...rest] = cells
    if (!name || /^package$/i.test(name) || /^[-─┼┬┴\s]+$/.test(name)) continue
    if (!/^\d/.test(current ?? '')) continue

    const latest = rest[rest.length - 1] ?? null
    const wanted = rest.length > 1 ? (rest[0] ?? null) : latest
    // Bun marks dev deps with a "(dev)" suffix on the name.
    const devMarked = /\(dev\)\s*$/i.test(name)

    out.push({
      name: name.replace(/\s*\(dev\)\s*$/i, ''),
      current: asVersionString(current),
      wanted: asVersionString(wanted),
      latest: asVersionString(latest),
      kind: devMarked ? 'dev' : 'prod',
      severity: classifySeverity(asVersionString(current), asVersionString(latest))
    })
  }
  return out
}

export async function getOutdated(
  manager: PackageManagerId,
  cwd: string
): Promise<OutdatedResult> {
  const command = buildCommand(manager, { type: 'outdated', json: manager !== 'bun' && manager !== 'deno' })
  if (!command.supported) {
    return { entries: [], problem: command.note ?? 'Not supported by this package manager.', raw: '' }
  }

  const result = await capture(command.bin, command.args, cwd)
  const raw = result.stdout || result.stderr

  if (result.failedToStart) {
    return { entries: [], problem: `${manager} is not installed or not on your PATH.`, raw }
  }

  let entries: OutdatedEntry[] = []
  switch (manager) {
    case 'npm':
    case 'pnpm':
      entries = parseKeyedOutdated(extractJson(result.stdout))
      break
    case 'yarn':
      entries = parseYarnOutdated(result.stdout)
      break
    case 'bun':
    case 'deno':
      entries = parseTableOutdated(result.stdout)
      break
  }

  // Empty output with a clean exit genuinely means "everything is current".
  if (entries.length === 0 && result.stdout.trim() === '' && result.code !== 0) {
    return {
      entries: [],
      problem: result.stderr.trim().split('\n')[0] ?? `${manager} outdated failed.`,
      raw
    }
  }

  return {
    entries: entries.sort(
      (a, b) => severityRank(b.severity) - severityRank(a.severity) || a.name.localeCompare(b.name)
    ),
    problem: null,
    raw
  }
}

function severityRank(severity: OutdatedEntry['severity']): number {
  return severity === 'major' ? 3 : severity === 'minor' ? 2 : severity === 'patch' ? 1 : 0
}

/* ------------------------------------------------------------------ *
 * Audit
 * ------------------------------------------------------------------ */

const EMPTY_AUDIT: AuditSummary = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 }

function readVulnCounts(value: unknown): AuditSummary | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  const num = (key: string): number => (typeof v[key] === 'number' ? (v[key] as number) : 0)

  const summary: AuditSummary = {
    info: num('info'),
    low: num('low'),
    moderate: num('moderate'),
    high: num('high'),
    critical: num('critical'),
    total: 0
  }
  summary.total =
    typeof v.total === 'number'
      ? (v.total as number)
      : summary.info + summary.low + summary.moderate + summary.high + summary.critical
  return summary
}

export async function getAudit(manager: PackageManagerId, cwd: string): Promise<AuditResult> {
  const command = buildCommand(manager, { type: 'audit', json: true })
  if (!command.supported) {
    return { summary: null, problem: command.note ?? 'Not supported by this package manager.', raw: '' }
  }

  const result = await capture(command.bin, command.args, cwd)
  const raw = result.stdout || result.stderr

  if (result.failedToStart) {
    return { summary: null, problem: `${manager} is not installed or not on your PATH.`, raw }
  }

  // npm / pnpm / bun: { metadata: { vulnerabilities: {...} } }
  const json = extractJson(result.stdout)
  if (json && typeof json === 'object') {
    const metadata = (json as { metadata?: unknown }).metadata as
      | { vulnerabilities?: unknown }
      | undefined
    const fromMetadata = readVulnCounts(metadata?.vulnerabilities)
    if (fromMetadata) return { summary: fromMetadata, problem: null, raw }

    // bun audit reports advisories keyed by package name.
    const advisories = (json as { advisories?: unknown }).advisories
    if (advisories && typeof advisories === 'object') {
      const summary = { ...EMPTY_AUDIT }
      for (const entry of Object.values(advisories as Record<string, unknown>)) {
        const list = Array.isArray(entry) ? entry : [entry]
        for (const item of list) {
          const severity = (item as { severity?: unknown })?.severity
          if (typeof severity !== 'string') continue
          if (severity in summary) {
            summary[severity as keyof Omit<AuditSummary, 'total'>] += 1
            summary.total += 1
          }
        }
      }
      return { summary, problem: null, raw }
    }
  }

  // Yarn classic emits NDJSON with an auditSummary record.
  for (const message of parseNdjson(result.stdout)) {
    const envelope = message as { type?: unknown; data?: unknown }
    if (envelope.type !== 'auditSummary') continue
    const counts = readVulnCounts((envelope.data as { vulnerabilities?: unknown })?.vulnerabilities)
    if (counts) return { summary: counts, problem: null, raw }
  }

  // A clean exit with nothing parseable means no vulnerabilities.
  if (result.code === 0) return { summary: { ...EMPTY_AUDIT }, problem: null, raw }

  return {
    summary: null,
    problem: result.stderr.trim().split('\n')[0] ?? 'Audit produced no parseable output.',
    raw
  }
}

/* ------------------------------------------------------------------ *
 * Registry lookup (for the "add package" flow)
 * ------------------------------------------------------------------ */

const REGISTRY = 'https://registry.npmjs.org'
const DOWNLOADS_API = 'https://api.npmjs.org/downloads/point/last-week'

export async function lookupPackage(name: string): Promise<RegistryPackage | null> {
  const clean = name.trim()
  // Guard against path traversal and scope typos before building a URL.
  if (!/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/i.test(clean)) return null

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10_000)

  try {
    const response = await fetch(`${REGISTRY}/${encodeURIComponent(clean).replace('%40', '@')}`, {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.npm.install-v1+json' }
    })
    if (!response.ok) return null

    const data = (await response.json()) as {
      name?: string
      description?: string
      license?: string
      homepage?: string
      'dist-tags'?: Record<string, string>
      versions?: Record<string, unknown>
    }

    const versions = Object.keys(data.versions ?? {})
    const latest = data['dist-tags']?.latest ?? versions[versions.length - 1] ?? null

    // Download counts are a nice-to-have; never let them fail the lookup.
    let weeklyDownloads: number | null = null
    try {
      const stats = await fetch(`${DOWNLOADS_API}/${clean}`, { signal: controller.signal })
      if (stats.ok) {
        const parsed = (await stats.json()) as { downloads?: unknown }
        weeklyDownloads = typeof parsed.downloads === 'number' ? parsed.downloads : null
      }
    } catch {
      /* ignore */
    }

    return {
      name: data.name ?? clean,
      description: data.description ?? null,
      version: latest,
      homepage: data.homepage ?? null,
      license: data.license ?? null,
      weeklyDownloads,
      // Newest first, capped — some packages have thousands of versions.
      versions: versions.reverse().slice(0, 100)
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
