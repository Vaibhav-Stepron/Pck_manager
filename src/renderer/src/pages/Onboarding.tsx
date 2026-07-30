import { useEffect, useRef } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FolderOpen,
  Package,
  Sparkles,
  Trash2,
  X
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatRelativeTime, shortenPath } from '@/lib/format'
import { EASE, gsap, prefersReducedMotion } from '@/lib/motion'
import { useProjectStore } from '@/store/project'
import { useSettingsStore } from '@/store/settings'
import { ManagerBadge } from '@/components/ui/Badge'
import { Button, IconButton } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState, Notice } from '@/components/ui/Empty'
import { Tooltip } from '@/components/ui/Tooltip'

/**
 * First screen: choose a project directory.
 *
 * The main process does the actual detection (package.json + lockfiles), so this
 * is purely the presentation of that result, plus the recent-projects list.
 */
export function Onboarding() {
  const pick = useProjectStore((state) => state.pick)
  const open = useProjectStore((state) => state.open)
  const loading = useProjectStore((state) => state.loading)
  const problem = useProjectStore((state) => state.problem)
  const clearProblem = useProjectStore((state) => state.clearProblem)

  const settings = useSettingsStore((state) => state.settings)
  const managers = useSettingsStore((state) => state.managers)
  const adopt = useSettingsStore((state) => state.adopt)

  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const container = rootRef.current
    if (!container) return

    const reduced = prefersReducedMotion()
    const context = gsap.context(() => {
      const targets = container.querySelectorAll('[data-animate]')
      if (reduced) {
        gsap.set(targets, { opacity: 1, y: 0 })
        return
      }
      gsap.fromTo(
        targets,
        { opacity: 0, y: 18 },
        {
          opacity: 1,
          y: 0,
          duration: 0.55,
          stagger: 0.07,
          ease: EASE.out,
          clearProps: 'transform'
        }
      )
    }, container)

    return () => context.revert()
  }, [])

  const installed = managers.filter((manager) => manager.installed)
  const recents = settings.recentProjects

  const removeRecent = async (path: string): Promise<void> => {
    adopt(await window.pkgpilot.project.removeRecent(path))
  }

  const clearRecents = async (): Promise<void> => {
    adopt(await window.pkgpilot.project.clearRecent())
  }

  return (
    <div ref={rootRef} className="relative flex min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl px-6 py-14">
        <div data-animate className="flex items-center gap-3.5">
          <span className="grid size-12 place-items-center rounded-panel bg-accent text-accent-fg">
            <Package className="size-6" aria-hidden />
          </span>
          <div>
            <p className="text-[0.69rem] font-semibold uppercase tracking-[0.08em] text-muted">
              Package control panel
            </p>
            <h1 className="text-[2.125rem] font-bold leading-[1.05] tracking-[-0.03em] text-primary">
              PkgPilot
            </h1>
          </div>
        </div>

        <p data-animate className="mt-5 max-w-xl text-[1.05rem] leading-relaxed text-secondary">
          Run npm, yarn, pnpm, bun and deno commands with live, detailed progress — from one place.
        </p>

        <div data-animate className="mt-10">
          <h2 className="text-[1.05rem] font-semibold tracking-[-0.02em] text-primary">
            Open a project
          </h2>
          <p className="mt-1.5 text-[0.84rem] leading-relaxed text-secondary">
            Choose the folder that contains your <code className="font-mono text-primary">package.json</code>.
            We'll read your scripts and dependencies, and detect which package manager the project
            already uses from its lockfile.
          </p>

          <Button
            variant="primary"
            size="lg"
            className="mt-4"
            icon={<FolderOpen />}
            iconRight={<ArrowRight />}
            loading={loading}
            onClick={() => void pick()}
          >
            Choose project folder
          </Button>
        </div>

        {problem && (
          <div data-animate className="mt-4">
            <Notice tone="warning" icon={<AlertTriangle />}>
              <div className="flex items-start gap-2">
                <span className="flex-1">{problem}</span>
                <IconButton label="Dismiss" size="sm" className="-mr-1 -mt-1" onClick={clearProblem}>
                  <X />
                </IconButton>
              </div>
            </Notice>
          </div>
        )}

        {/* Recent projects */}
        <div data-animate className="mt-9">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-muted">
              <Clock className="size-3.5" aria-hidden />
              Recent
            </h3>
            {recents.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => void clearRecents()}>
                Clear all
              </Button>
            )}
          </div>

          {recents.length === 0 ? (
            <Card padded={false}>
              <EmptyState
                compact
                icon={<FolderOpen />}
                title="No recent projects"
                description="Projects you open will show up here."
              />
            </Card>
          ) : (
            <ul className="space-y-2">
              {recents.map((recent) => (
                <li key={recent.path}>
                  <Card
                    interactive
                    padded={false}
                    className="group flex items-center gap-3 p-3"
                    onClick={() => void open(recent.path)}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-secondary">
                      <Package className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.85rem] font-medium text-primary">{recent.name}</p>
                      <p className="truncate text-[0.7rem] text-muted">{shortenPath(recent.path, 3)}</p>
                    </div>
                    {recent.manager && <ManagerBadge manager={recent.manager} />}
                    <span className="shrink-0 text-[0.68rem] text-muted">
                      {formatRelativeTime(recent.lastOpenedAt)}
                    </span>
                    <Tooltip content="Remove from list">
                      <IconButton
                        label="Remove from recent"
                        size="sm"
                        className="opacity-0 transition-opacity group-hover:opacity-100"
                        onClick={(event) => {
                          // Without this the card's own click handler would also
                          // fire and open the project we just removed.
                          event.stopPropagation()
                          void removeRecent(recent.path)
                        }}
                      >
                        <Trash2 />
                      </IconButton>
                    </Tooltip>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Detected managers */}
        <div data-animate className="mt-9">
          <h3 className="mb-3 flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-muted">
            <Sparkles className="size-3.5" aria-hidden />
            Package managers on this machine
          </h3>

          <div className="grid gap-2 sm:grid-cols-2">
            {managers.map((manager) => (
              <Card
                key={manager.id}
                className={cn('flex items-center gap-3', !manager.installed && 'opacity-60')}
              >
                <ManagerBadge manager={manager.id} version={manager.version} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.75rem] leading-tight text-secondary">
                    {manager.installed ? manager.tagline : 'Not installed'}
                  </p>
                  {!manager.installed && (
                    <code className="mt-0.5 block truncate font-mono text-[0.65rem] text-muted">
                      {manager.installHint}
                    </code>
                  )}
                </div>
              </Card>
            ))}
          </div>

          {installed.length === 0 && (
            <Notice tone="danger" icon={<AlertTriangle />} className="mt-3">
              No package managers were found on your PATH. If they work in your terminal but not
              here, PkgPilot may not have picked up your shell environment — check the Settings page
              for the PATH it resolved.
            </Notice>
          )}
        </div>
      </div>
    </div>
  )
}
