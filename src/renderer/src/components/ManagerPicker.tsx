import { CircleCheck, ExternalLink, Sparkles } from 'lucide-react'
import type { PackageManagerId } from '@shared/types'
import { cn } from '@/lib/cn'
import { useProjectStore } from '@/store/project'
import { useSettingsStore } from '@/store/settings'
import { Badge } from '@/components/ui/Badge'
import { Tooltip } from '@/components/ui/Tooltip'

const ACCENTS: Record<PackageManagerId, string> = {
  npm: 'text-npm',
  yarn: 'text-yarn',
  pnpm: 'text-pnpm',
  bun: 'text-bun',
  deno: 'text-deno'
}

/**
 * Grid of package managers. Selecting one changes which binary every command on
 * every page will use for this session.
 *
 * Managers that aren't installed stay visible rather than being hidden — seeing
 * that bun exists but isn't installed, with the command to get it, is more useful
 * than an incomplete list.
 */
export function ManagerPicker({ className }: { className?: string }) {
  const managers = useSettingsStore((state) => state.managers)
  const project = useProjectStore((state) => state.project)
  const selected = useProjectStore((state) => state.manager)
  const setManager = useProjectStore((state) => state.setManager)

  return (
    <div className={cn('grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5', className)}>
      {managers.map((info) => {
        const active = info.id === selected
        const detected = project?.detectedManagers.includes(info.id) ?? false
        const suggested = project?.suggestedManager === info.id

        return (
          <button
            key={info.id}
            type="button"
            // `aria-disabled` rather than `disabled`: a disabled button blocks
            // pointer events on its children, which would kill the "How to
            // install" link nested below.
            aria-disabled={!info.installed}
            aria-pressed={active}
            onClick={() => {
              if (!info.installed) return
              setManager(info.id)
            }}
            className={cn(
              'group relative flex flex-col items-start gap-1 rounded-card border p-3 text-left transition-all duration-200',
              active
                ? 'border-accent bg-accent-soft'
                : 'border-subtle bg-surface-1 hover:border-line-strong hover:shadow-card',
              !info.installed && 'cursor-not-allowed opacity-55'
            )}
          >
            <div className="flex w-full items-center gap-2">
              <span className={cn('text-[0.9rem] font-semibold', ACCENTS[info.id])}>{info.name}</span>
              {info.version && (
                <span className="font-mono text-[0.65rem] text-muted">{info.version}</span>
              )}
              {active && (
                <CircleCheck className="ml-auto size-4 shrink-0 text-accent" aria-hidden />
              )}
            </div>

            <p className="line-clamp-2 text-[0.7rem] leading-snug text-secondary">
              {info.installed ? info.tagline : 'Not installed on this machine'}
            </p>

            <div className="mt-1 flex flex-wrap items-center gap-1">
              {detected && (
                <Badge tone="info" size="xs">
                  lockfile
                </Badge>
              )}
              {suggested && !active && (
                <Badge tone="accent" size="xs" icon={<Sparkles />}>
                  suggested
                </Badge>
              )}
            </div>

            {!info.installed && (
              <Tooltip content={`Install with:\n${info.installHint}`} side="bottom">
                <span
                  role="link"
                  tabIndex={0}
                  className="mt-1 inline-flex items-center gap-1 text-[0.65rem] text-accent hover:underline"
                  onClick={(event) => {
                    // The card itself is a disabled button, but this link still
                    // needs to work, so stop the click from being swallowed.
                    event.stopPropagation()
                    void window.pkgpilot.system.openExternal(info.homepage)
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.stopPropagation()
                    void window.pkgpilot.system.openExternal(info.homepage)
                  }}
                >
                  How to install
                  <ExternalLink className="size-2.5" aria-hidden />
                </span>
              </Tooltip>
            )}
          </button>
        )
      })}
    </div>
  )
}
