import { useEffect, useState } from 'react'
import {
  ArrowUpCircle,
  Brush,
  Download,
  ExternalLink,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
  Wrench
} from 'lucide-react'
import type { ManagerAction, RegistryPackage } from '@shared/types'
import { cn } from '@/lib/cn'
import { describeAction, useRunAction } from '@/lib/actions'
import { formatCount } from '@/lib/format'
import { useStaggerIn } from '@/lib/motion'
import { useProjectStore } from '@/store/project'
import { useSettingsStore } from '@/store/settings'
import { useIsBusy } from '@/store/tasks'
import { toast } from '@/store/toast'
import { Badge, ManagerBadge } from '@/components/ui/Badge'
import { Button, IconButton } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Empty'
import { Checkbox, Input, SegmentedControl } from '@/components/ui/Input'
import { Tooltip } from '@/components/ui/Tooltip'
import { PageHeader } from '@/components/layout/PageHeader'
import { ManagerPicker } from '@/components/ManagerPicker'

type DependencyTarget = 'prod' | 'dev' | 'optional' | 'peer'

export function Packages() {
  const project = useProjectStore((state) => state.project)
  const manager = useProjectStore((state) => state.manager)
  const managers = useSettingsStore((state) => state.managers)
  const runAction = useRunAction()
  const busy = useIsBusy()

  const gridRef = useStaggerIn('[data-card]', { y: 12 }, [project?.path])

  if (!project || !manager) return null

  const managerInfo = managers.find((entry) => entry.id === manager)
  const preview = (action: ManagerAction): string => describeAction(manager, action)

  return (
    <div ref={gridRef} className="mx-auto w-full max-w-6xl">
      <PageHeader
        title="Package manager"
        description="Every command below runs with the manager selected here, in your project directory. The exact command line is shown before it runs."
        actions={
          <ManagerBadge manager={manager} version={managerInfo?.version} />
        }
      />

      <div data-card>
        <ManagerPicker />
      </div>

      {manager === 'deno' && (
        <Notice tone="info" className="mt-4">
          Deno reads <code className="font-mono">deno.json</code> rather than package.json scripts, and
          registry packages need an <code className="font-mono">npm:</code> prefix — PkgPilot adds that
          for you.
        </Notice>
      )}

      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        <div data-card>
          <InstallCard preview={preview} busy={busy} onRun={runAction} />
        </div>
        <div data-card>
          <AddPackageCard preview={preview} busy={busy} onRun={runAction} />
        </div>
        <div data-card>
          <UpdateCard preview={preview} busy={busy} onRun={runAction} />
        </div>
        <div data-card>
          <MaintenanceCard preview={preview} busy={busy} onRun={runAction} />
        </div>
      </div>

      <div data-card className="mt-6">
        <CustomCommandCard busy={busy} onRun={runAction} />
      </div>

      <div className="h-6" />
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Install
 * ------------------------------------------------------------------ */

interface CardProps {
  preview: (action: ManagerAction) => string
  busy: boolean
  onRun: (action: ManagerAction, options?: { silent?: boolean }) => Promise<boolean>
}

/** A row: label, explanation, the literal command, and a run button. */
function CommandRow({
  title,
  description,
  command,
  onRun,
  busy,
  variant = 'secondary',
  icon,
  disabled,
  disabledReason
}: {
  title: string
  description: string
  command: string
  onRun: () => void
  busy: boolean
  variant?: 'primary' | 'secondary' | 'outline' | 'danger'
  icon?: React.ReactNode
  disabled?: boolean
  disabledReason?: string
}) {
  const content = (
    <div
      className={cn(
        'flex items-start gap-3 rounded-control border border-subtle bg-surface-2 p-2.5',
        disabled && 'opacity-55'
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[0.8rem] font-medium leading-tight text-primary">{title}</p>
        <p className="mt-0.5 text-[0.7rem] leading-snug text-muted">{description}</p>
        <code
          data-selectable
          className="mt-1.5 block truncate font-mono text-[0.68rem] text-accent"
        >
          {command}
        </code>
      </div>
      <Button
        size="sm"
        variant={variant}
        icon={icon}
        disabled={busy || disabled}
        onClick={onRun}
        className="mt-0.5 shrink-0"
      >
        Run
      </Button>
    </div>
  )

  return disabled && disabledReason ? (
    <Tooltip content={disabledReason} side="top">
      <div className="w-full">{content}</div>
    </Tooltip>
  ) : (
    content
  )
}

function InstallCard({ preview, busy, onRun }: CardProps) {
  const project = useProjectStore((state) => state.project)
  const manager = useProjectStore((state) => state.manager)
  const hasLockfile = (project?.lockfiles.length ?? 0) > 0

  return (
    <Card className="h-full">
      <CardHeader
        icon={<Download />}
        title="Install"
        description="Bring node_modules in line with package.json."
      />
      <div className="mt-3.5 space-y-2">
        <CommandRow
          title="Install dependencies"
          description="Resolves and installs everything, updating the lockfile if needed."
          command={preview({ type: 'install' })}
          onRun={() => void onRun({ type: 'install' })}
          busy={busy}
          variant="primary"
          icon={<Download />}
        />
        <CommandRow
          title="Clean install from lockfile"
          description={
            manager === 'npm'
              ? 'Deletes node_modules and installs exactly what the lockfile pins.'
              : 'Installs exactly what the lockfile pins, failing if it would need changes.'
          }
          command={preview({ type: 'install', frozen: true })}
          onRun={() => void onRun({ type: 'install', frozen: true })}
          busy={busy}
          icon={<RefreshCw />}
          disabled={!hasLockfile}
          disabledReason="No lockfile in this project yet — run a normal install first."
        />
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------------ *
 * Add
 * ------------------------------------------------------------------ */

const TARGET_OPTIONS: { value: DependencyTarget; label: string }[] = [
  { value: 'prod', label: 'prod' },
  { value: 'dev', label: 'dev' },
  { value: 'optional', label: 'optional' },
  { value: 'peer', label: 'peer' }
]

function AddPackageCard({ preview, busy, onRun }: CardProps) {
  const [input, setInput] = useState('')
  const [target, setTarget] = useState<DependencyTarget>('prod')
  const [exact, setExact] = useState(false)
  const [lookup, setLookup] = useState<RegistryPackage | null>(null)
  const [looking, setLooking] = useState(false)

  // Parse the field into package specs. Space or comma separated so you can add
  // several at once, which is how people actually type this.
  const packages = input
    .split(/[\s,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)

  const action: ManagerAction = {
    type: 'add',
    packages,
    dev: target === 'dev',
    optional: target === 'optional',
    peer: target === 'peer',
    exact
  }

  // Look up the first package after the user stops typing, for the info card.
  useEffect(() => {
    const first = packages[0]
    if (!first) {
      setLookup(null)
      return
    }
    // Strip any version range before querying the registry.
    const name = first.replace(/^(npm|jsr):/, '').replace(/(?<!^)@[^@/]*$/, '')
    if (!name) return

    let cancelled = false
    setLooking(true)
    const timer = setTimeout(() => {
      void window.pkgpilot.analysis
        .lookup(name)
        .then((result) => {
          if (!cancelled) setLookup(result)
        })
        .catch(() => {
          if (!cancelled) setLookup(null)
        })
        .finally(() => {
          if (!cancelled) setLooking(false)
        })
    }, 450)

    return () => {
      cancelled = true
      clearTimeout(timer)
      setLooking(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packages[0]])

  const submit = (): void => {
    if (packages.length === 0) {
      toast.warning('Nothing to add', 'Type one or more package names first.')
      return
    }
    void onRun(action).then((started) => {
      if (started) setInput('')
    })
  }

  return (
    <Card className="h-full">
      <CardHeader
        icon={<Plus />}
        title="Add packages"
        description="Space- or comma-separated. Version ranges are allowed, e.g. react@^19."
      />

      <div className="mt-3.5 space-y-2.5">
        <Input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit()
          }}
          placeholder="react react-dom @types/node@^22"
          icon={looking ? <Loader2 className="animate-spin" /> : <Search />}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            size="sm"
            value={target}
            onChange={setTarget}
            options={TARGET_OPTIONS}
          />
          <Checkbox checked={exact} onChange={setExact} label="Exact version" />
        </div>

        {lookup && (
          <div className="rounded-control border border-subtle bg-surface-2 p-2.5">
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-[0.75rem] font-medium text-primary">
                {lookup.name}
              </span>
              {lookup.version && (
                <Badge tone="accent" size="xs" mono>
                  {lookup.version}
                </Badge>
              )}
              {lookup.weeklyDownloads !== null && (
                <span className="text-[0.65rem] text-muted">
                  {formatCount(lookup.weeklyDownloads)}/week
                </span>
              )}
              {lookup.homepage && (
                <Tooltip content="Open homepage">
                  <IconButton
                    label="Open homepage"
                    size="sm"
                    className="ml-auto"
                    onClick={() =>
                      void window.pkgpilot.system
                        .openExternal(lookup.homepage!)
                        .catch(() => toast.error('Could not open that link'))
                    }
                  >
                    <ExternalLink />
                  </IconButton>
                </Tooltip>
              )}
            </div>
            {lookup.description && (
              <p className="mt-1 line-clamp-2 text-[0.7rem] leading-snug text-secondary">
                {lookup.description}
              </p>
            )}
          </div>
        )}

        {packages.length > 0 && (
          <code
            data-selectable
            className="block break-all rounded-lg border border-subtle bg-surface-2 px-2.5 py-2 font-mono text-[0.68rem] text-accent"
          >
            {preview(action)}
          </code>
        )}

        <Button
          variant="primary"
          block
          icon={<Plus />}
          disabled={busy || packages.length === 0}
          onClick={submit}
        >
          {packages.length > 1 ? `Add ${packages.length} packages` : 'Add package'}
        </Button>
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------------ *
 * Update
 * ------------------------------------------------------------------ */

function UpdateCard({ preview, busy, onRun }: CardProps) {
  const outdated = useProjectStore((state) => state.outdated)
  const outdatedLoading = useProjectStore((state) => state.outdatedLoading)
  const loadOutdated = useProjectStore((state) => state.loadOutdated)

  const count = outdated?.entries.length ?? 0

  return (
    <Card className="h-full">
      <CardHeader
        icon={<ArrowUpCircle />}
        title="Update"
        description="Move dependencies forward, within your ranges or past them."
        action={
          <Tooltip content="Re-check the registry">
            <IconButton
              label="Refresh outdated list"
              size="sm"
              onClick={() => void loadOutdated()}
              disabled={outdatedLoading}
            >
              {outdatedLoading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            </IconButton>
          </Tooltip>
        }
      />

      {outdated?.problem && (
        <Notice tone="info" className="mt-3">
          {outdated.problem}
        </Notice>
      )}

      {!outdated?.problem && count > 0 && (
        <p className="mt-3 text-[0.72rem] text-secondary">
          {count} {count === 1 ? 'package is' : 'packages are'} behind the registry.
        </p>
      )}

      <div className="mt-3 space-y-2">
        <CommandRow
          title="Update within ranges"
          description="Respects the semver ranges already in package.json."
          command={preview({ type: 'update' })}
          onRun={() => void onRun({ type: 'update' })}
          busy={busy}
          icon={<ArrowUpCircle />}
        />
        <CommandRow
          title="Update to latest"
          description="Ignores your ranges — this can pull in breaking major versions."
          command={preview({ type: 'update', latest: true })}
          onRun={() => void onRun({ type: 'update', latest: true })}
          busy={busy}
          icon={<Layers />}
        />
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------------ *
 * Maintenance
 * ------------------------------------------------------------------ */

function MaintenanceCard({ preview, busy, onRun }: CardProps) {
  const manager = useProjectStore((state) => state.manager)

  // Mirrors the support matrix in the main process so we can disable rather than
  // let a command fail with a confusing manager error.
  const dedupeSupported = manager !== 'bun' && manager !== 'deno'
  const auditSupported = manager !== 'deno'
  const auditFixSupported = manager === 'npm' || manager === 'pnpm'
  const cacheSupported = manager !== 'deno'

  return (
    <Card className="h-full">
      <CardHeader
        icon={<Wrench />}
        title="Maintenance"
        description="Audits and housekeeping for the dependency tree and the cache."
      />
      <div className="mt-3.5 space-y-2">
        <CommandRow
          title="Security audit"
          description="Reports known vulnerabilities in your installed tree."
          command={auditSupported ? preview({ type: 'audit' }) : '—'}
          onRun={() => void onRun({ type: 'audit' })}
          busy={busy}
          icon={<ShieldCheck />}
          disabled={!auditSupported}
          disabledReason="Deno has no built-in audit command."
        />
        <CommandRow
          title="Fix vulnerabilities"
          description="Upgrades vulnerable packages where a compatible fix exists."
          command={auditFixSupported ? preview({ type: 'audit-fix' }) : '—'}
          onRun={() => void onRun({ type: 'audit-fix' })}
          busy={busy}
          icon={<ShieldCheck />}
          disabled={!auditFixSupported}
          disabledReason={`${manager} has no audit-fix command — upgrade the affected packages instead.`}
        />
        <CommandRow
          title="Deduplicate"
          description="Collapses duplicate versions that satisfy the same range."
          command={dedupeSupported ? preview({ type: 'dedupe' }) : '—'}
          onRun={() => void onRun({ type: 'dedupe' })}
          busy={busy}
          icon={<Layers />}
          disabled={!dedupeSupported}
          disabledReason={
            manager === 'bun'
              ? "Bun's installer dedupes automatically."
              : 'Not applicable to Deno.'
          }
        />
        <CommandRow
          title="Clean cache"
          description="Frees disk space; the next install re-downloads what it needs."
          command={cacheSupported ? preview({ type: 'cache-clean' }) : '—'}
          onRun={() => void onRun({ type: 'cache-clean' })}
          busy={busy}
          variant="outline"
          icon={<Brush />}
          disabled={!cacheSupported}
          disabledReason="Deno caches per-module; clear DENO_DIR manually."
        />
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------------ *
 * Custom command
 * ------------------------------------------------------------------ */

function CustomCommandCard({
  busy,
  onRun
}: {
  busy: boolean
  onRun: (action: ManagerAction) => Promise<boolean>
}) {
  const manager = useProjectStore((state) => state.manager)
  const [value, setValue] = useState('')

  const args = value
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean)

  const submit = (): void => {
    if (args.length === 0) return
    void onRun({ type: 'custom', args }).then((started) => {
      if (started) setValue('')
    })
  }

  return (
    <Card>
      <CardHeader
        icon={<Terminal />}
        title="Custom command"
        description={`Runs with ${manager}. The binary is fixed to the selected manager — you supply the arguments.`}
      />

      <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
        <div className="flex flex-1 items-center gap-2 rounded-control border border-line bg-surface-2 px-3">
          <span className="shrink-0 font-mono text-[0.78rem] font-semibold text-accent">
            {manager}
          </span>
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit()
            }}
            placeholder="run build --silent"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="h-10 min-w-0 flex-1 bg-transparent font-mono text-[0.78rem] text-primary outline-none placeholder:text-muted"
          />
        </div>
        <Button
          variant="primary"
          icon={<Terminal />}
          disabled={busy || args.length === 0}
          onClick={submit}
        >
          Run
        </Button>
      </div>

      <p className="mt-2 text-[0.68rem] leading-relaxed text-muted">
        Shell metacharacters (<code className="font-mono">; &amp; | ` $ &gt; &lt;</code>) are rejected —
        commands are spawned directly rather than through a shell, so they would be passed through
        literally and confuse the manager.
      </p>
    </Card>
  )
}
