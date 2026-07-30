import { execFile } from 'node:child_process'
import type { ManagerAction, PackageManagerId, PackageManagerInfo } from '@shared/types'
import { PACKAGE_MANAGER_IDS } from '@shared/types'
import { childEnv, isWindows } from './env'

/* ------------------------------------------------------------------ *
 * Static definitions
 * ------------------------------------------------------------------ */

interface ManagerDefinition {
  id: PackageManagerId
  name: string
  bin: string
  lockfiles: string[]
  tagline: string
  homepage: string
  installHint: string
}

export const MANAGER_DEFINITIONS: Record<PackageManagerId, ManagerDefinition> = {
  npm: {
    id: 'npm',
    name: 'npm',
    bin: 'npm',
    lockfiles: ['package-lock.json', 'npm-shrinkwrap.json'],
    tagline: 'Ships with Node.js. The safe default.',
    homepage: 'https://docs.npmjs.com/',
    installHint: 'Bundled with Node.js — install Node from https://nodejs.org'
  },
  yarn: {
    id: 'yarn',
    name: 'Yarn',
    bin: 'yarn',
    lockfiles: ['yarn.lock'],
    tagline: 'Workspaces and Plug’n’Play.',
    homepage: 'https://yarnpkg.com/',
    installHint: 'corepack enable && corepack prepare yarn@stable --activate'
  },
  pnpm: {
    id: 'pnpm',
    name: 'pnpm',
    bin: 'pnpm',
    lockfiles: ['pnpm-lock.yaml'],
    tagline: 'Content-addressed store, hard links, very fast.',
    homepage: 'https://pnpm.io/',
    installHint: 'npm install -g pnpm'
  },
  bun: {
    id: 'bun',
    name: 'Bun',
    bin: 'bun',
    lockfiles: ['bun.lock', 'bun.lockb'],
    tagline: 'Fastest installs, built-in runtime.',
    homepage: 'https://bun.sh/',
    installHint: 'curl -fsSL https://bun.sh/install | bash'
  },
  deno: {
    id: 'deno',
    name: 'Deno',
    bin: 'deno',
    lockfiles: ['deno.lock'],
    tagline: 'Secure runtime with npm compatibility.',
    homepage: 'https://deno.com/',
    installHint: 'curl -fsSL https://deno.land/install.sh | sh'
  }
}

/** Every lockfile we know about, mapped back to its manager. */
export const LOCKFILE_OWNERS: { file: string; manager: PackageManagerId }[] = PACKAGE_MANAGER_IDS.flatMap(
  (id) => MANAGER_DEFINITIONS[id].lockfiles.map((file) => ({ file, manager: id }))
)

/* ------------------------------------------------------------------ *
 * Detection
 * ------------------------------------------------------------------ */

function run(bin: string, args: string[], timeout = 6000): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      {
        timeout,
        encoding: 'utf8',
        env: childEnv(),
        // npm/yarn/pnpm are .cmd shims on Windows and can't be exec'd directly.
        shell: isWindows,
        windowsHide: true
      },
      (error, stdout) => {
        if (error) return resolve(null)
        resolve(stdout.trim() || null)
      }
    )
  })
}

async function whichBin(bin: string): Promise<string | null> {
  const out = await run(isWindows ? 'where' : 'which', [bin], 4000)
  return out ? (out.split(/\r?\n/)[0]?.trim() ?? null) : null
}

/** `bun --version` prints "1.3.9"; `deno --version` prints three lines. */
function normalizeVersion(id: PackageManagerId, raw: string | null): string | null {
  if (!raw) return null
  if (id === 'deno') {
    const match = /deno\s+(\d+\.\d+\.\d+[^\s]*)/i.exec(raw)
    return match?.[1] ?? raw.split(/\r?\n/)[0]?.trim() ?? null
  }
  const first = raw.split(/\r?\n/)[0]?.trim() ?? ''
  // Yarn Berry prints just the version; strip a leading "v" if present.
  return first.replace(/^v/, '') || null
}

async function detectOne(id: PackageManagerId): Promise<PackageManagerInfo> {
  const def = MANAGER_DEFINITIONS[id]
  const [rawVersion, path] = await Promise.all([run(def.bin, ['--version']), whichBin(def.bin)])
  const version = normalizeVersion(id, rawVersion)

  return {
    id: def.id,
    name: def.name,
    bin: def.bin,
    installed: version !== null,
    version,
    path,
    lockfiles: def.lockfiles,
    tagline: def.tagline,
    homepage: def.homepage,
    installHint: def.installHint
  }
}

let cache: { at: number; value: PackageManagerInfo[] } | null = null
const CACHE_TTL = 30_000

export async function detectManagers(force = false): Promise<PackageManagerInfo[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL) return cache.value

  const value = await Promise.all(PACKAGE_MANAGER_IDS.map(detectOne))
  cache = { at: Date.now(), value }
  return value
}

export function invalidateManagerCache(): void {
  cache = null
}

/* ------------------------------------------------------------------ *
 * Command matrix
 * ------------------------------------------------------------------ */

export type { ManagerAction }

export interface CommandSpec {
  bin: string
  args: string[]
  /** Command line as the user would type it, for display and copy-to-clipboard. */
  display: string
  /** False when this manager has no equivalent for the action. */
  supported: boolean
  /** Explains an unsupported action, or a caveat about the built command. */
  note?: string
}

/**
 * Flags that make each manager emit clean, line-oriented, non-interactive output.
 *
 * Deliberately skipped for `--json` reads (outdated/audit) so nothing extra can
 * contaminate the JSON we have to parse.
 */
function reporterFlags(id: PackageManagerId, action: ManagerAction['type']): string[] {
  const mutating =
    action === 'install' || action === 'add' || action === 'remove' || action === 'update'
  const parsedAsJson = action === 'outdated' || action === 'audit'

  switch (id) {
    case 'npm':
      return mutating ? ['--no-fund', '--no-audit'] : []
    case 'pnpm':
      // append-only turns pnpm's redrawing spinner into one line per event,
      // which is exactly what our log parser and log view want.
      return parsedAsJson ? [] : ['--reporter=append-only']
    case 'yarn':
      return mutating ? ['--non-interactive'] : []
    default:
      return []
  }
}

function unsupported(bin: string, note: string): CommandSpec {
  return { bin, args: [], display: '', supported: false, note }
}

function spec(bin: string, args: string[], note?: string): CommandSpec {
  const printable = args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a))
  return { bin, args, display: [bin, ...printable].join(' '), supported: true, note }
}

export function buildCommand(id: PackageManagerId, action: ManagerAction): CommandSpec {
  const { bin } = MANAGER_DEFINITIONS[id]
  const extra = reporterFlags(id, action.type)

  switch (action.type) {
    /* ---------------- install everything ---------------- */
    case 'install': {
      if (!action.frozen) return spec(bin, ['install', ...extra])
      switch (id) {
        case 'npm':
          return spec(bin, ['ci', ...extra], 'npm ci deletes node_modules and installs strictly from the lockfile.')
        case 'yarn':
          return spec(bin, ['install', '--immutable', ...extra], 'Yarn 1 uses --frozen-lockfile instead of --immutable.')
        case 'pnpm':
          return spec(bin, ['install', '--frozen-lockfile', ...extra])
        case 'bun':
          return spec(bin, ['install', '--frozen-lockfile'])
        case 'deno':
          return spec(bin, ['install', '--frozen'])
      }
    }

    /* ---------------- add packages ---------------- */
    case 'add': {
      const pkgs = action.packages
      if (pkgs.length === 0) return unsupported(bin, 'No packages selected.')

      switch (id) {
        case 'npm': {
          const flags: string[] = []
          if (action.global) flags.push('--global')
          if (action.dev) flags.push('--save-dev')
          if (action.optional) flags.push('--save-optional')
          if (action.peer) flags.push('--save-peer')
          if (action.exact) flags.push('--save-exact')
          return spec(bin, ['install', ...flags, ...pkgs, ...extra])
        }
        case 'yarn': {
          if (action.global) return spec(bin, ['global', 'add', ...pkgs], 'Yarn 2+ dropped `yarn global add`; use `yarn dlx` or a tool manager.')
          const flags: string[] = []
          if (action.dev) flags.push('--dev')
          if (action.optional) flags.push('--optional')
          if (action.peer) flags.push('--peer')
          if (action.exact) flags.push('--exact')
          return spec(bin, ['add', ...flags, ...pkgs, ...extra])
        }
        case 'pnpm': {
          const flags: string[] = []
          if (action.global) flags.push('--global')
          if (action.dev) flags.push('--save-dev')
          if (action.optional) flags.push('--save-optional')
          if (action.peer) flags.push('--save-peer')
          if (action.exact) flags.push('--save-exact')
          return spec(bin, ['add', ...flags, ...pkgs, ...extra])
        }
        case 'bun': {
          const flags: string[] = []
          if (action.global) flags.push('--global')
          if (action.dev) flags.push('--dev')
          if (action.optional) flags.push('--optional')
          if (action.peer) flags.push('--peer')
          if (action.exact) flags.push('--exact')
          return spec(bin, ['add', ...flags, ...pkgs])
        }
        case 'deno': {
          if (action.global) return unsupported(bin, 'Deno has no global package store; use `deno install` for scripts.')
          // Deno needs an explicit npm: specifier for registry packages.
          const specs = pkgs.map((p) => (/^(npm|jsr|https?):/.test(p) ? p : `npm:${p}`))
          const flags = action.dev ? ['--dev'] : []
          return spec(bin, ['add', ...flags, ...specs], 'Registry packages are prefixed with `npm:` for Deno.')
        }
      }
    }

    /* ---------------- remove packages ---------------- */
    case 'remove': {
      const pkgs = action.packages
      if (pkgs.length === 0) return unsupported(bin, 'No packages selected.')

      switch (id) {
        case 'npm':
          return spec(bin, ['uninstall', ...(action.global ? ['--global'] : []), ...pkgs, ...extra])
        case 'yarn':
          return action.global
            ? spec(bin, ['global', 'remove', ...pkgs])
            : spec(bin, ['remove', ...pkgs, ...extra])
        case 'pnpm':
          return spec(bin, ['remove', ...(action.global ? ['--global'] : []), ...pkgs, ...extra])
        case 'bun':
          return spec(bin, ['remove', ...(action.global ? ['--global'] : []), ...pkgs])
        case 'deno':
          return spec(bin, ['remove', ...pkgs])
      }
    }

    /* ---------------- update ---------------- */
    case 'update': {
      const pkgs = action.packages ?? []
      switch (id) {
        case 'npm':
          // `npm update` respects the semver range in package.json; to cross a
          // major you have to reinstall at @latest.
          return action.latest && pkgs.length
            ? spec(bin, ['install', ...pkgs.map((p) => `${p}@latest`), ...extra], 'Installs @latest, which can cross major versions.')
            : spec(bin, ['update', ...pkgs, ...extra])
        case 'yarn':
          return spec(bin, ['up', ...(action.latest ? ['--latest'] : []), ...pkgs, ...extra], 'Yarn 1 uses `yarn upgrade` instead of `yarn up`.')
        case 'pnpm':
          return spec(bin, ['update', ...(action.latest ? ['--latest'] : []), ...pkgs, ...extra])
        case 'bun':
          return spec(bin, ['update', ...(action.latest ? ['--latest'] : []), ...pkgs])
        case 'deno':
          return spec(bin, ['outdated', '--update', ...(action.latest ? ['--latest'] : []), ...pkgs])
      }
    }

    /* ---------------- outdated ---------------- */
    case 'outdated': {
      const json = action.json ?? true
      switch (id) {
        case 'npm':
          return spec(bin, ['outdated', ...(json ? ['--json'] : [])])
        case 'yarn':
          return spec(bin, ['outdated', ...(json ? ['--json'] : [])], 'Yarn 2+ requires the `interactive-tools` plugin for `yarn outdated`.')
        case 'pnpm':
          return spec(bin, ['outdated', ...(json ? ['--json'] : []), ...extra])
        case 'bun':
          return spec(bin, ['outdated'], 'bun outdated prints a table; it has no --json output.')
        case 'deno':
          return spec(bin, ['outdated'])
      }
    }

    /* ---------------- audit ---------------- */
    case 'audit': {
      const json = action.json ?? true
      switch (id) {
        case 'npm':
          return spec(bin, ['audit', ...(json ? ['--json'] : [])])
        case 'yarn':
          return spec(bin, ['audit', ...(json ? ['--json'] : [])], 'Yarn 2+ uses `yarn npm audit`.')
        case 'pnpm':
          return spec(bin, ['audit', ...(json ? ['--json'] : []), ...extra])
        case 'bun':
          return spec(bin, ['audit', ...(json ? ['--json'] : [])], 'Requires Bun 1.2.15 or newer.')
        case 'deno':
          return unsupported(bin, 'Deno has no built-in audit command.')
      }
    }

    case 'audit-fix': {
      switch (id) {
        case 'npm':
          return spec(bin, ['audit', 'fix', ...(action.force ? ['--force'] : []), ...extra], action.force ? '--force can install breaking major versions.' : undefined)
        case 'yarn':
          return unsupported(bin, 'Yarn has no `audit fix`; upgrade the offending packages instead.')
        case 'pnpm':
          return spec(bin, ['audit', '--fix', ...extra])
        case 'bun':
          return unsupported(bin, 'Bun has no `audit fix` yet.')
        case 'deno':
          return unsupported(bin, 'Deno has no audit command.')
      }
    }

    /* ---------------- maintenance ---------------- */
    case 'dedupe': {
      switch (id) {
        case 'npm':
          return spec(bin, ['dedupe', ...extra])
        case 'yarn':
          return spec(bin, ['dedupe'], 'Yarn 1 needs the external `yarn-deduplicate` tool.')
        case 'pnpm':
          return spec(bin, ['dedupe', ...extra])
        case 'bun':
          return unsupported(bin, 'Bun’s installer dedupes automatically.')
        case 'deno':
          return unsupported(bin, 'Not applicable to Deno.')
      }
    }

    case 'cache-clean': {
      switch (id) {
        case 'npm':
          return spec(bin, ['cache', 'clean', '--force'], 'Clears the whole npm cache; the next install re-downloads everything.')
        case 'yarn':
          return spec(bin, ['cache', 'clean'])
        case 'pnpm':
          return spec(bin, ['store', 'prune', ...extra], 'Removes store entries no longer referenced by any project.')
        case 'bun':
          return spec(bin, ['pm', 'cache', 'rm'])
        case 'deno':
          return unsupported(bin, 'Deno caches per-module; clear DENO_DIR manually.')
      }
    }

    /* ---------------- scripts ---------------- */
    case 'script': {
      const rest = action.extraArgs?.length ? action.extraArgs : []
      switch (id) {
        case 'npm':
          return spec(bin, ['run', action.name, ...(rest.length ? ['--', ...rest] : [])])
        case 'yarn':
          return spec(bin, ['run', action.name, ...rest])
        case 'pnpm':
          return spec(bin, ['run', action.name, ...rest, ...extra])
        case 'bun':
          return spec(bin, ['run', action.name, ...rest])
        case 'deno':
          return spec(bin, ['task', action.name, ...rest], 'Deno runs tasks from deno.json, not package.json scripts.')
      }
    }

    case 'custom':
      return spec(bin, action.args)
  }
}
