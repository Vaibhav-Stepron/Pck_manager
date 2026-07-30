import { useState } from 'react'
import { ChevronRight, Play, Search, SquareTerminal, Zap } from 'lucide-react'
import { cn } from '@/lib/cn'
import { describeAction, useRunAction } from '@/lib/actions'
import { useStaggerIn } from '@/lib/motion'
import { useProjectStore } from '@/store/project'
import { useIsBusy } from '@/store/tasks'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState, Notice } from '@/components/ui/Empty'
import { Input } from '@/components/ui/Input'
import { Tooltip } from '@/components/ui/Tooltip'
import { PageHeader, SectionTitle } from '@/components/layout/PageHeader'

export function Scripts() {
  const project = useProjectStore((state) => state.project)
  const manager = useProjectStore((state) => state.manager)
  const runAction = useRunAction()
  const busy = useIsBusy()

  const [query, setQuery] = useState('')
  const listRef = useStaggerIn('[data-script]', { y: 10, stagger: 0.03 }, [project?.path, query])

  if (!project || !manager) return null

  const needle = query.trim().toLowerCase()
  const matching = project.scripts.filter(
    (script) =>
      !needle ||
      script.name.toLowerCase().includes(needle) ||
      script.command.toLowerCase().includes(needle)
  )
  const runnable = matching.filter((script) => !script.lifecycle)
  const lifecycle = matching.filter((script) => script.lifecycle)

  return (
    <div ref={listRef} className="mx-auto w-full max-w-4xl">
      <PageHeader
        title="Scripts"
        description={`Runs with ${manager}. Output streams to the Terminal page while the script is alive.`}
        actions={
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter scripts…"
            icon={<Search />}
            spellCheck={false}
            className="h-9 w-56"
          />
        }
      />

      {manager === 'deno' && (
        <Notice tone="warning" className="mb-4">
          Deno runs tasks from <code className="font-mono">deno.json</code>, not package.json scripts.
          The scripts listed here may not exist as Deno tasks.
        </Notice>
      )}

      {project.scripts.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={<SquareTerminal />}
            title="No scripts"
            description="This project's package.json has no scripts section."
          />
        </Card>
      ) : (
        <>
          {runnable.length > 0 && (
            <div className="mb-6">
              <SectionTitle title={`Scripts (${runnable.length})`} />
              <ul className="space-y-2">
                {runnable.map((script) => (
                  <li key={script.name} data-script>
                    <ScriptRow
                      name={script.name}
                      command={script.command}
                      preview={describeAction(manager, { type: 'script', name: script.name })}
                      busy={busy}
                      onRun={() => void runAction({ type: 'script', name: script.name })}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {lifecycle.length > 0 && (
            <div>
              <SectionTitle title={`Lifecycle hooks (${lifecycle.length})`} />
              <p className="-mt-1 mb-3 text-[0.72rem] leading-relaxed text-muted">
                These run automatically as part of install and publish. You can trigger one manually,
                but usually you don't need to.
              </p>
              <ul className="space-y-2">
                {lifecycle.map((script) => (
                  <li key={script.name} data-script>
                    <ScriptRow
                      name={script.name}
                      command={script.command}
                      preview={describeAction(manager, { type: 'script', name: script.name })}
                      busy={busy}
                      lifecycle
                      onRun={() => void runAction({ type: 'script', name: script.name })}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {matching.length === 0 && (
            <Card padded={false}>
              <EmptyState
                compact
                icon={<Search />}
                title="No scripts match"
                description={`Nothing matches "${query}".`}
              />
            </Card>
          )}
        </>
      )}

      <div className="h-6" />
    </div>
  )
}

function ScriptRow({
  name,
  command,
  preview,
  busy,
  lifecycle = false,
  onRun
}: {
  name: string
  command: string
  preview: string
  busy: boolean
  lifecycle?: boolean
  onRun: () => void
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <Card padded={false} className="overflow-hidden">
      <div className="flex items-center gap-3 p-3">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="grid size-7 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-primary"
          aria-label={expanded ? 'Collapse' : 'Expand'}
          aria-expanded={expanded}
        >
          <ChevronRight
            className={cn('size-4 transition-transform duration-200', expanded && 'rotate-90')}
          />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-mono text-[0.8rem] font-semibold text-primary">
              {name}
            </span>
            {lifecycle && (
              <Tooltip content="Runs automatically during install or publish">
                <Badge tone="warning" size="xs" icon={<Zap />}>
                  lifecycle
                </Badge>
              </Tooltip>
            )}
          </div>
          <code className="mt-0.5 block truncate font-mono text-[0.7rem] text-muted">{command}</code>
        </div>

        <Button
          size="sm"
          variant={lifecycle ? 'outline' : 'primary'}
          icon={<Play />}
          disabled={busy}
          onClick={onRun}
          className="shrink-0"
        >
          Run
        </Button>
      </div>

      {expanded && (
        <div className="border-t border-subtle bg-surface-2 px-3 py-2.5">
          <p className="mb-1 text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-muted">
            Full command
          </p>
          <code
            data-selectable
            className="block whitespace-pre-wrap break-all font-mono text-[0.7rem] text-secondary"
          >
            {command}
          </code>
          <p className="mb-1 mt-2.5 text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-muted">
            PkgPilot will run
          </p>
          <code
            data-selectable
            className="block whitespace-pre-wrap break-all font-mono text-[0.7rem] text-accent"
          >
            {preview}
          </code>
        </div>
      )}
    </Card>
  )
}
