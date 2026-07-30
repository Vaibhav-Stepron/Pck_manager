import { useMemo, useState } from 'react'
import {
  ArrowUpCircle,
  Boxes,
  CircleAlert,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Trash2
} from 'lucide-react'
import type { DependencyEntry, DependencyKind, OutdatedEntry } from '@shared/types'
import { cn } from '@/lib/cn'
import { useRunAction } from '@/lib/actions'
import { cleanVersion } from '@/lib/format'
import { useProjectStore } from '@/store/project'
import { useIsBusy } from '@/store/tasks'
import { Badge } from '@/components/ui/Badge'
import { Button, IconButton } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState, Notice } from '@/components/ui/Empty'
import { Checkbox, Input, SegmentedControl } from '@/components/ui/Input'
import { Tooltip } from '@/components/ui/Tooltip'
import { PageHeader } from '@/components/layout/PageHeader'

type Filter = 'all' | DependencyKind | 'outdated' | 'missing'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'prod', label: 'Prod' },
  { value: 'dev', label: 'Dev' },
  { value: 'outdated', label: 'Outdated' },
  { value: 'missing', label: 'Missing' }
]

const KIND_TONE = {
  prod: 'accent',
  dev: 'info',
  peer: 'warning',
  optional: 'neutral'
} as const

const SEVERITY_TONE = {
  major: 'danger',
  minor: 'warning',
  patch: 'info',
  none: 'neutral'
} as const

export function Dependencies() {
  const project = useProjectStore((state) => state.project)
  const outdated = useProjectStore((state) => state.outdated)
  const outdatedLoading = useProjectStore((state) => state.outdatedLoading)
  const loadOutdated = useProjectStore((state) => state.loadOutdated)
  const runAction = useRunAction()
  const busy = useIsBusy()

  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  // Index the outdated report by name so each row is an O(1) lookup rather than
  // a scan of the whole list.
  const outdatedByName = useMemo(() => {
    const map = new Map<string, OutdatedEntry>()
    for (const entry of outdated?.entries ?? []) map.set(entry.name, entry)
    return map
  }, [outdated])

  const rows = useMemo(() => {
    const all = project?.dependencies ?? []
    const needle = query.trim().toLowerCase()

    return all.filter((dep) => {
      if (needle && !dep.name.toLowerCase().includes(needle)) return false
      switch (filter) {
        case 'all':
          return true
        case 'outdated':
          return outdatedByName.has(dep.name)
        case 'missing':
          return !dep.local && dep.installedVersion === null
        default:
          return dep.kind === filter
      }
    })
  }, [project?.dependencies, query, filter, outdatedByName])

  if (!project) return null

  const toggle = (name: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const toggleAll = (): void => {
    setSelected((current) =>
      current.size === rows.length ? new Set() : new Set(rows.map((row) => row.name))
    )
  }

  const selectedNames = [...selected]

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col">
      <PageHeader
        title="Dependencies"
        description={`${project.dependencies.length} declared in package.json.`}
        actions={
          <Tooltip content="Re-check the registry for newer versions">
            <Button
              variant="secondary"
              icon={outdatedLoading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              disabled={outdatedLoading}
              onClick={() => void loadOutdated()}
            >
              Check outdated
            </Button>
          </Tooltip>
        }
      />

      {outdated?.problem && (
        <Notice tone="info" icon={<CircleAlert />} className="mb-3">
          {outdated.problem}
        </Notice>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SegmentedControl value={filter} onChange={setFilter} options={FILTERS} size="sm" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by name…"
          icon={<Search />}
          spellCheck={false}
          className="h-9 max-w-xs"
        />
        <span className="tabular ml-auto text-[0.7rem] text-muted">
          {rows.length} of {project.dependencies.length}
        </span>
      </div>

      {/* Bulk action bar appears only when something is selected. */}
      {selectedNames.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-control border border-accent/35 bg-accent-soft px-3 py-2">
          <span className="text-[0.75rem] font-medium text-accent">
            {selectedNames.length} selected
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<ArrowUpCircle />}
              disabled={busy}
              onClick={() =>
                void runAction({ type: 'update', packages: selectedNames, latest: true }).then(
                  (started) => started && setSelected(new Set())
                )
              }
            >
              Update to latest
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 />}
              disabled={busy}
              onClick={() =>
                void runAction({ type: 'remove', packages: selectedNames }).then(
                  (started) => started && setSelected(new Set())
                )
              }
            >
              Remove
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        </div>
      )}

      <Card padded={false} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={<Boxes />}
            title={query || filter !== 'all' ? 'Nothing matches' : 'No dependencies'}
            description={
              query || filter !== 'all'
                ? 'Try a different filter or search term.'
                : 'This project has no dependencies declared in package.json.'
            }
          />
        ) : (
          <>
            <div className="flex shrink-0 items-center gap-3 border-b border-subtle px-3 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-muted">
              <Checkbox
                checked={selected.size === rows.length && rows.length > 0}
                onChange={toggleAll}
                label=""
                className="shrink-0"
              />
              <span className="flex-1">Package</span>
              <span className="w-24 text-right">Range</span>
              <span className="w-24 text-right">Installed</span>
              <span className="w-24 text-right">Latest</span>
              <span className="w-16" />
            </div>

            <ul className="min-h-0 flex-1 overflow-y-auto">
              {rows.map((dep) => (
                <DependencyRow
                  key={`${dep.kind}:${dep.name}`}
                  dependency={dep}
                  outdated={outdatedByName.get(dep.name) ?? null}
                  checked={selected.has(dep.name)}
                  onToggle={() => toggle(dep.name)}
                  busy={busy}
                  onRemove={() => void runAction({ type: 'remove', packages: [dep.name] })}
                  onUpdate={() =>
                    void runAction({ type: 'update', packages: [dep.name], latest: true })
                  }
                />
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  )
}

function DependencyRow({
  dependency,
  outdated,
  checked,
  onToggle,
  busy,
  onRemove,
  onUpdate
}: {
  dependency: DependencyEntry
  outdated: OutdatedEntry | null
  checked: boolean
  onToggle: () => void
  busy: boolean
  onRemove: () => void
  onUpdate: () => void
}) {
  const missing = !dependency.local && dependency.installedVersion === null

  return (
    <li
      className={cn(
        'group flex items-center gap-3 border-b border-subtle/60 px-3 py-2 transition-colors last:border-0',
        checked ? 'bg-accent-soft' : 'hover:bg-surface-2'
      )}
    >
      <Checkbox checked={checked} onChange={onToggle} label="" className="shrink-0" />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-mono text-[0.78rem] text-primary">{dependency.name}</span>
          <Badge tone={KIND_TONE[dependency.kind]} size="xs">
            {dependency.kind}
          </Badge>
          {dependency.local && (
            <Tooltip content="Linked from a local path or workspace, not the registry">
              <Badge tone="neutral" size="xs" icon={<Link2 />}>
                local
              </Badge>
            </Tooltip>
          )}
          {missing && (
            <Tooltip content="Declared in package.json but not present in node_modules">
              <Badge tone="danger" size="xs" icon={<CircleAlert />}>
                missing
              </Badge>
            </Tooltip>
          )}
        </div>
      </div>

      <span className="tabular w-24 shrink-0 text-right font-mono text-[0.72rem] text-secondary">
        {dependency.range}
      </span>

      <span
        className={cn(
          'tabular w-24 shrink-0 text-right font-mono text-[0.72rem]',
          missing ? 'text-danger' : 'text-primary'
        )}
      >
        {dependency.installedVersion ?? '—'}
      </span>

      <span className="w-24 shrink-0 text-right">
        {outdated?.latest ? (
          <Badge tone={SEVERITY_TONE[outdated.severity]} size="xs" mono>
            {cleanVersion(outdated.latest)}
          </Badge>
        ) : (
          <span className="text-[0.72rem] text-muted">—</span>
        )}
      </span>

      <span className="flex w-16 shrink-0 justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        {outdated && (
          <Tooltip content={`Update to ${outdated.latest}`}>
            <IconButton label="Update package" size="sm" disabled={busy} onClick={onUpdate}>
              <ArrowUpCircle />
            </IconButton>
          </Tooltip>
        )}
        <Tooltip content="Remove package">
          <IconButton label="Remove package" size="sm" disabled={busy} onClick={onRemove}>
            <Trash2 />
          </IconButton>
        </Tooltip>
      </span>
    </li>
  )
}
