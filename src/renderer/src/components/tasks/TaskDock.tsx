import { useEffect, useRef } from 'react'
import { Ban, ChevronUp, Terminal, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { EASE, gsap, prefersReducedMotion } from '@/lib/motion'
import { useNavStore } from '@/store/nav'
import { useTasksStore } from '@/store/tasks'
import { Badge, ManagerBadge, StatusDot } from '@/components/ui/Badge'
import { Button, IconButton } from '@/components/ui/Button'
import { ProgressBar } from '@/components/ui/Progress'
import { Tooltip } from '@/components/ui/Tooltip'
import { MetricsRow, stageLabel } from './TaskProgress'

/**
 * Bottom dock summarising in-flight work.
 *
 * Its job is that the user never loses sight of a running install just because
 * they navigated to another page — the Terminal page has the full console, this
 * is the always-visible ambient version.
 */
export function TaskDock() {
  const tasks = useTasksStore((state) => state.tasks)
  const cancel = useTasksStore((state) => state.cancel)
  const setActive = useTasksStore((state) => state.setActive)
  const go = useNavStore((state) => state.go)
  const view = useNavStore((state) => state.view)

  const running = tasks.filter((task) => task.status === 'running' || task.status === 'pending')
  // Most recent running task is the one worth showing.
  const current = running[running.length - 1] ?? null

  const ref = useRef<HTMLDivElement | null>(null)
  const visible = current !== null && view !== 'tasks'

  useEffect(() => {
    const element = ref.current
    if (!element) return

    if (prefersReducedMotion()) {
      gsap.set(element, { y: visible ? 0 : 90, opacity: visible ? 1 : 0 })
      return
    }

    const tween = gsap.to(element, {
      y: visible ? 0 : 90,
      opacity: visible ? 1 : 0,
      duration: visible ? 0.42 : 0.28,
      ease: visible ? EASE.out : EASE.inOut
    })
    return () => {
      tween.kill()
    }
  }, [visible])

  // Kept mounted so the exit animation can play; pointer events are disabled
  // while hidden so it can't swallow clicks on the page beneath.
  return (
    <div
      ref={ref}
      style={{ transform: 'translateY(90px)', opacity: 0 }}
      className={cn(
        'pointer-events-none absolute inset-x-4 bottom-4 z-40',
        visible && 'pointer-events-auto'
      )}
      aria-hidden={!visible}
    >
      {current && (
        <div className="overflow-hidden rounded-panel border border-line bg-surface-1 shadow-float">
          <div className="flex items-center gap-3 px-3.5 py-2.5">
            <StatusDot status="running" />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-[0.8rem] font-semibold text-primary">{current.label}</p>
                {current.manager && <ManagerBadge manager={current.manager} />}
                <Badge tone="accent" size="xs">
                  {stageLabel(current.stage)}
                </Badge>
                {running.length > 1 && (
                  <span className="text-[0.68rem] text-muted">
                    +{running.length - 1} more running
                  </span>
                )}
              </div>
              <code className="mt-0.5 block truncate font-mono text-[0.68rem] text-muted">
                {current.display}
              </code>
              <MetricsRow metrics={current.metrics} className="mt-1" />
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Tooltip content="Open the full console">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Terminal />}
                  iconRight={<ChevronUp />}
                  onClick={() => {
                    setActive(current.id)
                    go('tasks')
                  }}
                >
                  Details
                </Button>
              </Tooltip>
              <Tooltip content="Cancel this command">
                <IconButton label="Cancel command" size="sm" onClick={() => void cancel(current.id)}>
                  <Ban />
                </IconButton>
              </Tooltip>
            </div>
          </div>

          <ProgressBar
            value={current.progress}
            size="sm"
            className="rounded-none"
            label={`${current.label} progress`}
          />
        </div>
      )}
    </div>
  )
}

/** Small banner shown when starting a task failed outright. */
export function TaskErrorBanner() {
  const lastError = useTasksStore((state) => state.lastError)
  const dismiss = useTasksStore((state) => state.dismissError)

  if (!lastError) return null

  return (
    <div className="mx-4 mt-3 flex items-start gap-2.5 rounded-control border border-danger/35 bg-danger-soft px-3 py-2.5">
      <p className="min-w-0 flex-1 text-xs leading-relaxed text-danger" data-selectable>
        {lastError}
      </p>
      <IconButton label="Dismiss" size="sm" onClick={dismiss}>
        <X />
      </IconButton>
    </div>
  )
}
