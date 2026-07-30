import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { delimiter, join } from 'node:path'

/**
 * On macOS (and Linux, when launched from a .desktop file) a GUI app inherits a
 * minimal PATH — typically `/usr/bin:/bin:/usr/sbin:/sbin`. Anything installed
 * via Homebrew, nvm, volta, fnm, bun or corepack is therefore invisible, and
 * spawning `pnpm` fails with ENOENT even though it works in the user's terminal.
 *
 * We fix that once at startup by asking the user's login shell what PATH it has,
 * then union it with a list of well-known install locations that actually exist.
 */

const WINDOWS = platform() === 'win32'

/** Directories worth adding even when the login shell probe fails. */
function candidateDirs(): string[] {
  const home = homedir()
  if (WINDOWS) {
    return [
      join(home, 'AppData', 'Roaming', 'npm'),
      join(home, 'AppData', 'Local', 'pnpm'),
      join(home, '.bun', 'bin'),
      join(home, '.volta', 'bin'),
      join(home, 'scoop', 'shims')
    ]
  }
  return [
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    '/usr/local/sbin',
    join(home, '.bun', 'bin'),
    join(home, '.volta', 'bin'),
    join(home, '.deno', 'bin'),
    join(home, '.cargo', 'bin'),
    join(home, '.local', 'bin'),
    join(home, '.local', 'share', 'pnpm'),
    join(home, 'Library', 'pnpm'),
    join(home, '.yarn', 'bin'),
    join(home, '.npm-global', 'bin'),
    join(home, '.fnm'),
    '/usr/local/opt/node/bin'
  ]
}

/** Ask the login shell for its PATH. Resolves to null on any failure. */
function probeLoginShellPath(): Promise<string | null> {
  if (WINDOWS) return Promise.resolve(null)

  const shell = process.env.SHELL || '/bin/bash'
  // `-i` loads interactive rc files (where nvm/fnm/volta usually live), `-l`
  // loads the login profile. A marker keeps us safe from rc files that print
  // banners on startup.
  const script = 'printf "__PKGPILOT_PATH__%s__END__" "$PATH"'

  return new Promise((resolve) => {
    execFile(
      shell,
      ['-ilc', script],
      { timeout: 5000, encoding: 'utf8', maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (error && !stdout) return resolve(null)
        const match = /__PKGPILOT_PATH__([\s\S]*?)__END__/.exec(stdout)
        resolve(match?.[1]?.trim() || null)
      }
    )
  })
}

let resolvedPath: string = process.env.PATH ?? ''
let ready: Promise<string> | null = null

function mergePaths(...sources: (string | null | undefined)[]): string {
  const seen = new Set<string>()
  const out: string[] = []

  for (const source of sources) {
    if (!source) continue
    for (const dir of source.split(delimiter)) {
      const trimmed = dir.trim()
      if (!trimmed || seen.has(trimmed)) continue
      seen.add(trimmed)
      out.push(trimmed)
    }
  }
  return out.join(delimiter)
}

/**
 * Resolves the PATH once and caches it. Safe to await repeatedly — subsequent
 * calls return the cached value without re-spawning a shell.
 */
export async function initEnvironment(): Promise<string> {
  if (ready) return ready

  ready = (async () => {
    const shellPath = await probeLoginShellPath()
    const extras = candidateDirs().filter((dir) => existsSync(dir))
    resolvedPath = mergePaths(shellPath, process.env.PATH, extras.join(delimiter))
    // Make it the default for everything we spawn from here on.
    process.env.PATH = resolvedPath
    return resolvedPath
  })()

  return ready
}

export function getResolvedPath(): string {
  return resolvedPath
}

/**
 * Environment for spawned child processes.
 *
 * We deliberately strip Electron's own markers so child Node processes don't
 * think they're running inside Electron, and force colour-free output so our log
 * parser sees clean lines.
 *
 * Note: we do NOT set `CI=1`. It looks tempting for quieter output, but it
 * changes manager semantics — Yarn 2+ treats CI as `--immutable`, which makes
 * `yarn add` fail. Reporter/progress flags are passed per-command instead
 * (see `buildCommand` in package-managers.ts).
 */
export function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env }

  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_NO_ATTACH_CONSOLE
  delete env.NODE_OPTIONS

  env.PATH = resolvedPath
  // Keep output line-oriented and parseable.
  env.FORCE_COLOR = '0'
  env.NO_COLOR = '1'
  env.TERM = 'dumb'
  env.npm_config_color = 'false'
  env.npm_config_progress = 'false'
  env.npm_config_fund = 'false'
  env.npm_config_update_notifier = 'false'
  env.ADBLOCK = '1'
  env.DISABLE_OPENCOLLECTIVE = '1'

  return { ...env, ...extra }
}

export const isWindows = WINDOWS
