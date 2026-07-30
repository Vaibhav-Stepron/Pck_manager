import { execFile } from 'node:child_process'
import type { Dirent } from 'node:fs'
import { readFile, readdir, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type {
  DependencyEntry,
  DependencyKind,
  LockfileInfo,
  PackageManagerId,
  ProjectInfo,
  ProjectScanResult,
  ScriptEntry
} from '@shared/types'
import { childEnv, isWindows } from './env'
import { LOCKFILE_OWNERS } from './package-managers'

/* ------------------------------------------------------------------ *
 * package.json
 * ------------------------------------------------------------------ */

interface RawPackageJson {
  name?: unknown
  version?: unknown
  description?: unknown
  private?: unknown
  license?: unknown
  type?: unknown
  scripts?: unknown
  dependencies?: unknown
  devDependencies?: unknown
  peerDependencies?: unknown
  optionalDependencies?: unknown
  packageManager?: unknown
  workspaces?: unknown
  engines?: unknown
}

const LIFECYCLE_SCRIPTS = new Set([
  'prepare',
  'prepublish',
  'prepublishOnly',
  'prepack',
  'postpack',
  'preinstall',
  'install',
  'postinstall',
  'preuninstall',
  'postuninstall',
  'preversion',
  'postversion',
  'prerestart',
  'postrestart'
])

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

function asStringRecord(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const out: Record<string, string> = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === 'string') out[key] = raw
  }
  return out
}

function parseScripts(value: unknown): ScriptEntry[] {
  return Object.entries(asStringRecord(value))
    .map(([name, command]) => ({
      name,
      command,
      lifecycle: LIFECYCLE_SCRIPTS.has(name) || /^(pre|post)[A-Z]/.test(name)
    }))
    .sort((a, b) => {
      // Surface the scripts people actually click first.
      if (a.lifecycle !== b.lifecycle) return a.lifecycle ? 1 : -1
      return a.name.localeCompare(b.name)
    })
}

function parseWorkspaces(value: unknown): string[] | null {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string')
  if (typeof value === 'object' && value !== null) {
    const packages = (value as { packages?: unknown }).packages
    if (Array.isArray(packages)) return packages.filter((v): v is string => typeof v === 'string')
  }
  return null
}

/** `link:`, `file:`, `workspace:` and git ranges aren't registry versions. */
function isLocalRange(range: string): boolean {
  return /^(link|file|workspace|portal|git|git\+|github:|npm:.*@(link|file))/.test(range)
}

function collectDependencies(pkg: RawPackageJson): DependencyEntry[] {
  const groups: [DependencyKind, unknown][] = [
    ['prod', pkg.dependencies],
    ['dev', pkg.devDependencies],
    ['peer', pkg.peerDependencies],
    ['optional', pkg.optionalDependencies]
  ]

  const out: DependencyEntry[] = []
  for (const [kind, raw] of groups) {
    for (const [name, range] of Object.entries(asStringRecord(raw))) {
      out.push({ name, range, kind, installedVersion: null, local: isLocalRange(range) })
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/* ------------------------------------------------------------------ *
 * Filesystem probes
 * ------------------------------------------------------------------ */

async function detectLockfiles(root: string): Promise<LockfileInfo[]> {
  const found = await Promise.all(
    LOCKFILE_OWNERS.map(async ({ file, manager }) => {
      try {
        const info = await stat(join(root, file))
        if (!info.isFile()) return null
        return { manager, file, mtime: info.mtimeMs, size: info.size } satisfies LockfileInfo
      } catch {
        return null
      }
    })
  )
  // Newest first — that's the manager the user most likely ran last.
  return found.filter((f): f is LockfileInfo => f !== null).sort((a, b) => b.mtime - a.mtime)
}

/** Reads installed versions out of node_modules, bounded so we don't fan out unboundedly. */
async function readInstalledVersions(
  root: string,
  deps: DependencyEntry[]
): Promise<Map<string, string>> {
  const versions = new Map<string, string>()
  const CONCURRENCY = 24
  let cursor = 0

  async function worker(): Promise<void> {
    while (cursor < deps.length) {
      const dep = deps[cursor++]
      if (!dep) return
      try {
        const raw = await readFile(join(root, 'node_modules', dep.name, 'package.json'), 'utf8')
        const version = asString((JSON.parse(raw) as RawPackageJson).version)
        if (version) versions.set(dep.name, version)
      } catch {
        // Not installed, or an unreadable/symlinked workspace package.
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, deps.length) }, worker))
  return versions
}

async function readGitBranch(root: string): Promise<string | null> {
  try {
    const head = await readFile(join(root, '.git', 'HEAD'), 'utf8')
    const match = /^ref:\s*refs\/heads\/(.+)$/m.exec(head.trim())
    if (match?.[1]) return match[1]
    // Detached HEAD — show the short sha.
    return head.trim().slice(0, 7) || null
  } catch {
    // Not a git repo, or a worktree/submodule where .git is a file pointer.
    return null
  }
}

async function readPnpmWorkspace(root: string): Promise<string[] | null> {
  try {
    const raw = await readFile(join(root, 'pnpm-workspace.yaml'), 'utf8')
    // Deliberately not a full YAML parse — we only need the packages list.
    const globs = [...raw.matchAll(/^\s*-\s*['"]?([^'"\n#]+)['"]?\s*$/gm)]
      .map((m) => m[1]?.trim())
      .filter((v): v is string => Boolean(v))
    return globs.length ? globs : null
  } catch {
    return null
  }
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target)
    return true
  } catch {
    return false
  }
}

/* ------------------------------------------------------------------ *
 * Manager choice
 * ------------------------------------------------------------------ */

function parsePackageManagerField(field: string | null): PackageManagerId | null {
  if (!field) return null
  const name = field.split('@')[0]?.trim().toLowerCase()
  const known: PackageManagerId[] = ['npm', 'yarn', 'pnpm', 'bun', 'deno']
  return known.find((id) => id === name) ?? null
}

/**
 * Priority: the `packageManager` field (it's the declared intent, and corepack
 * enforces it) > the newest lockfile > the user's configured default.
 */
function chooseManager(
  field: string | null,
  lockfiles: LockfileInfo[],
  fallback: PackageManagerId
): PackageManagerId {
  return parsePackageManagerField(field) ?? lockfiles[0]?.manager ?? fallback
}

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

export async function scanProject(
  root: string,
  fallbackManager: PackageManagerId = 'npm'
): Promise<ProjectScanResult> {
  const packageJsonPath = join(root, 'package.json')

  let raw: string
  try {
    raw = await readFile(packageJsonPath, 'utf8')
  } catch {
    return {
      ok: false,
      code: 'no-package-json',
      path: root,
      message: `No package.json found in ${basename(root) || root}.`
    }
  }

  let pkg: RawPackageJson
  try {
    pkg = JSON.parse(raw) as RawPackageJson
    if (typeof pkg !== 'object' || pkg === null || Array.isArray(pkg)) throw new Error('not an object')
  } catch (error) {
    return {
      ok: false,
      code: 'invalid-package-json',
      path: root,
      message: `package.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  const dependencies = collectDependencies(pkg)
  const packageManagerField = asString(pkg.packageManager)

  const [lockfiles, installed, gitBranch, nodeModulesPresent, pnpmWorkspaces] = await Promise.all([
    detectLockfiles(root),
    readInstalledVersions(root, dependencies),
    readGitBranch(root),
    pathExists(join(root, 'node_modules')),
    readPnpmWorkspace(root)
  ])

  for (const dep of dependencies) {
    dep.installedVersion = installed.get(dep.name) ?? null
  }

  const project: ProjectInfo = {
    path: root,
    packageJsonPath,
    name: asString(pkg.name) ?? basename(root),
    version: asString(pkg.version),
    description: asString(pkg.description),
    private: pkg.private === true,
    type: pkg.type === 'module' ? 'module' : pkg.type === 'commonjs' ? 'commonjs' : null,
    license: asString(pkg.license),
    scripts: parseScripts(pkg.scripts),
    dependencies,
    detectedManagers: [...new Set(lockfiles.map((l) => l.manager))],
    packageManagerField,
    suggestedManager: chooseManager(packageManagerField, lockfiles, fallbackManager),
    lockfiles,
    workspaces: parseWorkspaces(pkg.workspaces) ?? pnpmWorkspaces,
    engines: Object.keys(asStringRecord(pkg.engines)).length ? asStringRecord(pkg.engines) : null,
    nodeModulesPresent,
    nodeModulesSize: null,
    gitBranch,
    scannedAt: Date.now()
  }

  return { ok: true, project }
}

/**
 * Measures node_modules on demand — it's slow enough (tens of thousands of
 * inodes) that it must not block the initial scan.
 *
 * Uses `du` where available because a JS recursive walk of node_modules is
 * dramatically slower; falls back to a bounded walk on Windows.
 */
export async function measureNodeModules(root: string): Promise<number | null> {
  const target = join(root, 'node_modules')
  if (!(await pathExists(target))) return null

  if (!isWindows) {
    const viaDu = await new Promise<number | null>((resolve) => {
      execFile(
        'du',
        ['-sk', target],
        { timeout: 30_000, encoding: 'utf8', env: childEnv(), maxBuffer: 1024 * 64 },
        (error, stdout) => {
          if (error) return resolve(null)
          const kb = Number.parseInt(stdout.trim().split(/\s+/)[0] ?? '', 10)
          resolve(Number.isFinite(kb) ? kb * 1024 : null)
        }
      )
    })
    if (viaDu !== null) return viaDu
  }

  // Fallback: walk it ourselves, with a depth cap so a pathological symlink
  // cycle can't hang the main process.
  let total = 0
  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 12) return
    let entries: Dirent[]
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        await walk(full, depth + 1)
      } else if (entry.isFile()) {
        try {
          total += (await stat(full)).size
        } catch {
          /* vanished mid-walk */
        }
      }
    }
  }
  await walk(target, 0)
  return total
}
