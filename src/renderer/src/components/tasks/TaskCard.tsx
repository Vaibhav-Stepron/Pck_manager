import { useEffect, useRef, useState } from 'react'
import {
  Ban,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleSlash,
  Clipboard,
  ClipboardCheck,
  Loader2
} from 'lucide-react'
import type { Task, TaskStatus } from '@shared/types'
import { cn } from '@/lib/cn'
import { formatDuration } from '@/lib/format'
import { EASE, gsap, prefersReducedMotion, pulse } from '@/lib/motion'
import { useTasksStore } from '@/store/tasks'
import { Badge, ManagerBadge } from '@/components/ui/Badge'
import { Button, IconButton } from '@/components/ui/Button'
import { ProgressBar, ProgressRing } from '@/components/ui/Progress'
import { Tooltip } from '@/components/ui/Tooltip'
import { LogView } from './LogView'
import { MetricsRow, StageStepper, hasStages, stageLabel } from './TaskProgress'

const STATUS_META: Record<
  TaskStatus,
  { icon: typeof CircleCheck; tone: string; label: string; badge: 'success' | 'danger' | 'accent' | 'neutral' }
> = {
  pending: { icon: Loader2, tone: 'text-warning', label: 'Starting', badge: 'neutral' },
  running: { icon: Loader2, tone: 'text-accent', label: 'Running', badge: 'accent' },
  success: { icon: CircleCheck, tone: 'text-success', label: 'Succeeded', badge: 'success' },
  error: { icon: CircleAlert, tone: 'text-danger', label: 'Failed', badge: 'danger' },
  cancelled: { icon: CircleSlash, tone: 'text-muted', label: 'Cancelled', badge: 'neutral' }
}

/** Live elapsed time, ticking only while the task actually runs. */
function useElapsed(task: Task): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (task.status !== 'running') return
    // 250ms is frequent enough to look live without re-rendering the card 60×/s.
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [task.status])

  const start = task.startedAt ?? task.createdAt
  const end = task.endedAt ?? now
  return Math.max(0, end - start)
}

export function TaskCard({
  task,
  defaultExpanded = false,
  className
}: {
  task: Task
  defaultExpanded?: boolean
  className?: string
}) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [copied, setCopied] = useState(false)
  const cancel = useTasksStore((state) => state.cancel)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const previousStatus = useRef<TaskStatus>(task.status)

  const elapsed = useElapsed(task)
  const meta = STATUS_META[task.status]
  const running = task.status === 'running' || task.status === 'pending'
  const showStages = hasStages(task.kind)

  // Flash the card once when a task settles, so a failure that scrolls into view
  // in a long list still registers.
  useEffect(() => {
    if (previousStatus.current === task.status) return
    previousStatus.current = task.status
    if (task.status === 'error') pulse(cardRef.current, 'var(--app-danger)')
    else if (task.status === 'success') pulse(cardRef.current, 'var(--app-success)')
  }, [task.status])

  // Animate the disclosure by measuring the natural height — `height: auto`
  // can't be transitioned, and a fixed max-height would clip long logs.
  useEffect(() => {
    const body = bodyRef.current
    if (!body) return

    if (prefersReducedMotion()) {
      gsap.set(body, { height: expanded ? 'auto' : 0, opacity: expanded ? 1 : 0 })
      return
    }

    const tween = expanded
      ? gsap.fromTo(
          body,
          { height: 0, opacity: 0 },
          { height: 'auto', opacity: 1, duration: 0.36, ease: EASE.out }
        )
      : gsap.to(body, { height: 0, opacity: 0, duration: 0.26, ease: EASE.inOut })

    return () => {
      tween.kill()
    }
  }, [expanded])

  const copyCommand = (): void => {
    void navigator.clipboard.writeText(task.display).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  }

  const percent = task.progress === null ? null : Math.round(task.progress * 100)

  return (
    <div
      ref={cardRef}
      className={cn(
        'bg-surface-1 overflow-hidden rounded-card border shadow-card transition-colors',
        task.status === 'error' ? 'border-danger/35' : 'border-subtle',
        className
      )}
    >
      <div className="flex items-start gap-3 p-3.5">
        <ProgressRing
          value={task.status === 'success' ? 1 : running ? task.progress : (task.progress ?? 1)}
          tone={task.status === 'error' ? 'danger' : task.status === 'cancelled' ? 'warning' : task.status === 'success' ? 'success' : 'accent'}
          size={42}
        >
          {running && percent === null ? (
            <meta.icon className={cn('size-4 animate-spin', meta.tone)} aria-hidden />
          ) : running ? (
            <span className="text-accent">{percent}%</span>
          ) : (
            <meta.icon className={cn('size-4', meta.tone)} aria-hidden />
          )}
        </ProgressRing>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-[0.85rem] font-semibold text-primary">{task.label}</p>
            {task.manager && <ManagerBadge manager={task.manager} />}
            <Badge tone={meta.badge} size="xs">
              {running ? stageLabel(task.stage) : meta.label}
            </Badge>
            <span className="tabular ml-auto shrink-0 text-[0.7rem] text-muted">
              {formatDuration(elapsed)}
            </span>
          </div>

          <div className="mt-1 flex items-center gap-1.5">
            <code
              data-selectable
              className="min-w-0 flex-1 truncate font-mono text-[0.7rem] text-secondary"
            >
              {task.display}
            </code>
            <Tooltip content={copied ? 'Copied' : 'Copy command'}>
              <IconButton label="Copy command" size="sm" onClick={copyCommand}>
                {copied ? <ClipboardCheck className="text-success" /> : <Clipboard />}
              </IconButton>
            </Tooltip>
          </div>

          {running && (
            <ProgressBar
              value={task.progress}
              tone="accent"
              className="mt-2.5"
              label={`${task.label} progress`}
            />
          )}

          {showStages && (running || task.status === 'success') && (
            <StageStepper stage={task.stage} status={task.status} className="mt-2.5" />
          )}

          <MetricsRow metrics={task.metrics} className="mt-2" />

          {task.error && (
            <p className="mt-2 text-[0.72rem] leading-relaxed text-danger" data-selectable>
              {task.error}
            </p>
          )}

          {!running && task.exitCode !== null && task.exitCode !== 0 && (
            <p className="tabular mt-1 text-[0.7rem] text-muted">
              Exit code {task.exitCode}
              {task.signal && ` · signal ${task.signal}`}
            </p>
          )}

          <div className="mt-2.5 flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setExpanded((value) => !value)}
              icon={
                <ChevronRight
                  className={cn('transition-transform duration-200', expanded && 'rotate-90')}
                />
              }
            >
              {expanded ? 'Hide output' : `Show output${task.logs.length ? ` (${task.logs.length})` : ''}`}
            </Button>

            {running && (
              <Button size="sm" variant="outline" icon={<Ban />} onClick={() => void cancel(task.id)}>
                Cancel
              </Button>
            )}
          </div>
        </div>
      </div>

      <div ref={bodyRef} style={{ height: 0, opacity: 0 }} className="overflow-hidden">
        <div className="px-3.5 pb-3.5">
          <LogView
            key={task.id}
            logs={task.logs}
            running={running}
            className="max-h-[22rem] min-h-[8rem]"
          />
        </div>
      </div>
    </div>
  )
}
