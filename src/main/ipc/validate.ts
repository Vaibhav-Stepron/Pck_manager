import type { ManagerAction, PackageManagerId, TaskKind } from '@shared/types'
import { PACKAGE_MANAGER_IDS } from '@shared/types'

/**
 * Validation for everything crossing the IPC boundary.
 *
 * The renderer is our own code, but it is also the part of the app that handles
 * text the user pastes and JSON we fetch from a registry. Since these values end
 * up in an argv, a string that starts with `-` becomes a *flag* rather than a
 * package name — that's how `install lodash --registry=http://attacker` sneaks
 * in. So every value gets checked here, close to the spawn, rather than trusting
 * the caller.
 */

export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

function fail(message: string): never {
  throw new ValidationError(message)
}

/* ------------------------------------------------------------------ *
 * Primitives
 * ------------------------------------------------------------------ */

export function asPlainString(value: unknown, field: string, maxLength = 512): string {
  if (typeof value !== 'string') fail(`${field} must be a string.`)
  if (value.length > maxLength) fail(`${field} is too long.`)
  // Control characters have no legitimate use here and can corrupt a log view.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) fail(`${field} contains control characters.`)
  return value
}

export function asManagerId(value: unknown): PackageManagerId {
  if (typeof value !== 'string' || !PACKAGE_MANAGER_IDS.includes(value as PackageManagerId)) {
    fail(`Unknown package manager: ${String(value)}`)
  }
  return value as PackageManagerId
}

export function asAbsolutePath(value: unknown, field = 'path'): string {
  const path = asPlainString(value, field, 4096)
  if (path.trim() === '') fail(`${field} is empty.`)
  // Windows drive letters, UNC paths, and POSIX roots.
  if (!/^([a-zA-Z]:[\\/]|\\\\|\/)/.test(path)) fail(`${field} must be an absolute path.`)
  return path
}

export function asBoolean(value: unknown): boolean {
  return value === true
}

/* ------------------------------------------------------------------ *
 * Package specifiers
 * ------------------------------------------------------------------ */

/**
 * Accepts `lodash`, `@scope/pkg`, `react@19`, `@scope/pkg@^1.2.3`,
 * `npm:react@19` and `jsr:@std/path` (Deno). Rejects flags, paths, URLs and
 * anything with shell-ish punctuation.
 */
const PACKAGE_SPEC =
  /^(?:(?:npm|jsr):)?(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(?:@[a-zA-Z0-9-._~^>=<|\s*+]+)?$/

export function asPackageSpec(value: unknown, field = 'package'): string {
  const spec = asPlainString(value, field, 214).trim()
  if (spec === '') fail('Package name is empty.')
  if (spec.startsWith('-')) fail(`"${spec}" looks like a command-line flag, not a package.`)
  if (!PACKAGE_SPEC.test(spec)) fail(`"${spec}" is not a valid package name or version range.`)
  return spec
}

export function asPackageList(value: unknown, field = 'packages'): string[] {
  if (!Array.isArray(value)) fail(`${field} must be an array.`)
  if (value.length === 0) fail('No packages were selected.')
  if (value.length > 200) fail('Too many packages in one command.')
  return value.map((entry) => asPackageSpec(entry, field))
}

/** npm script names are permissive, but must not look like a flag. */
export function asScriptName(value: unknown): string {
  const name = asPlainString(value, 'script name', 214).trim()
  if (name === '') fail('Script name is empty.')
  if (name.startsWith('-')) fail(`"${name}" looks like a flag, not a script name.`)
  if (!/^[a-zA-Z0-9:._\-/]+$/.test(name)) fail(`"${name}" contains characters we don't allow in a script name.`)
  return name
}

/**
 * Extra arguments the user typed for a script or a custom command.
 *
 * Flags ARE allowed here — passing `--watch` to a test script is the point — but
 * we still forbid control characters and shell metacharacters, because on Windows
 * we spawn through cmd.exe.
 */
export function asExtraArgs(value: unknown, field = 'arguments'): string[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) fail(`${field} must be an array.`)
  if (value.length > 64) fail('Too many arguments.')

  return value.map((entry) => {
    const arg = asPlainString(entry, field, 1024)
    if (/[;&|`$<>\n\r]/.test(arg)) {
      fail(`Argument "${arg}" contains shell metacharacters, which aren't allowed.`)
    }
    return arg
  })
}

/* ------------------------------------------------------------------ *
 * Actions
 * ------------------------------------------------------------------ */

const KIND_BY_ACTION: Record<ManagerAction['type'], TaskKind> = {
  install: 'install',
  add: 'add',
  remove: 'remove',
  update: 'update',
  outdated: 'outdated',
  audit: 'audit',
  'audit-fix': 'audit-fix',
  dedupe: 'dedupe',
  'cache-clean': 'cache-clean',
  script: 'script',
  custom: 'custom'
}

export function taskKindFor(action: ManagerAction): TaskKind {
  return KIND_BY_ACTION[action.type]
}

/** Rebuilds the action from scratch so no unexpected fields survive. */
export function asManagerAction(value: unknown): ManagerAction {
  if (typeof value !== 'object' || value === null) fail('Action must be an object.')
  const input = value as Record<string, unknown>
  const type = input.type

  switch (type) {
    case 'install':
      return { type, frozen: asBoolean(input.frozen) }
    case 'add':
      return {
        type,
        packages: asPackageList(input.packages),
        dev: asBoolean(input.dev),
        exact: asBoolean(input.exact),
        global: asBoolean(input.global),
        optional: asBoolean(input.optional),
        peer: asBoolean(input.peer)
      }
    case 'remove':
      return { type, packages: asPackageList(input.packages), global: asBoolean(input.global) }
    case 'update':
      return {
        type,
        // Updating everything is legitimate, so an empty list is allowed here.
        packages: input.packages === undefined ? [] : asUpdateList(input.packages),
        latest: asBoolean(input.latest)
      }
    case 'outdated':
      return { type, json: input.json !== false }
    case 'audit':
      return { type, json: input.json !== false }
    case 'audit-fix':
      return { type, force: asBoolean(input.force) }
    case 'dedupe':
    case 'cache-clean':
      return { type }
    case 'script':
      return { type, name: asScriptName(input.name), extraArgs: asExtraArgs(input.extraArgs) }
    case 'custom':
      return { type, args: asCustomArgs(input.args) }
    default:
      return fail(`Unknown action type: ${String(type)}`)
  }
}

function asUpdateList(value: unknown): string[] {
  if (!Array.isArray(value)) fail('packages must be an array.')
  if (value.length === 0) return []
  if (value.length > 200) fail('Too many packages in one command.')
  return value.map((entry) => asPackageSpec(entry, 'packages'))
}

/**
 * The custom-command field. The binary is chosen by the selected manager, never
 * by the user, so this validates only the arguments — but it must reject an empty
 * list, since `npm` with no arguments just prints help.
 */
function asCustomArgs(value: unknown): string[] {
  const args = asExtraArgs(value, 'command')
  if (args.length === 0) fail('Enter a command to run.')
  return args
}
