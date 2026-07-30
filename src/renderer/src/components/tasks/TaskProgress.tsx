import { useEffect, useRef } from 'react'
import { Check } from 'lucide-react'
import type { TaskKind, TaskMetrics, TaskStage, TaskStatus } from '@shared/types'
import { cn } from '@/lib/cn'
import { formatCount } from '@/lib/format'
import { EASE, gsap, prefersReducedMotion } from '@/lib/motion'

/**
 * Stages we show for install-like commands. `starting` and `done` are real stages
 * in the model but aren't worth a step of their own in the UI — the first is
 * instantaneous and the second is the completion state of the whole card.
 */
const VISIBLE_STAGES: { id: TaskStage; label: string }[] = [
  { id: 'resolving', label: 'Resolve' },
  { id: 'fetching', label: 'Fetch' },
  { id: 'linking', label: 'Link' },
  { id: 'building', label: 'Build' },
  { id: 'finalizing', label: 'Finish' }
]

const STAGE_ORDER: TaskStage[] = [
  'starting',
  'resolving',
  'fetching',
  'linking',
  'building',
  'auditing',
  'finalizing',
  'done'
]

function stageIndex(stage: TaskStage): number {
  return STAGE_ORDER.indexOf(stage)
}

const STAGE_LABELS: Record<TaskStage, string> = {
  starting: 'Starting',
  resolving: 'Resolving dependencies',
  fetching: 'Fetching packages',
  linking: 'Linking into node_modules',
  building: 'Building native modules',
  auditing: 'Auditing',
  finalizing: 'Finishing up',
  done: 'Done'
}

export function stageLabel(stage: TaskStage): string {
  return STAGE_LABELS[stage]
}

/** True for commands that move through install phases worth stepping through. */
export function hasStages(kind: TaskKind): boolean {
  return (
    kind === 'install' ||
    kind === 'add' ||
    kind === 'remove' ||
    kind === 'update' ||
    kind === 'dedupe' ||
    kind === 'audit-fix'
  )
}

export function StageStepper({
  stage,
  status,
  className
}: {
  stage: TaskStage
  status: TaskStatus
  className?: string
}) {
  const current = stageIndex(stage)
  const finished = status === 'success'
  const failed = status === 'error' || status === 'cancelled'

  return (
    <ol className={cn('flex items-center gap-1', className)}>
      {VISIBLE_STAGES.map((entry) => {
        const entryIndex = stageIndex(entry.id)
        const isDone = finished || current > entryIndex
        const isActive = !finished && !failed && current === entryIndex
        // A stage we never observed but have moved past still counts as done —
        // pnpm skips resolution entirely when the lockfile is current.
        const isPending = !isDone && !isActive

        return (
          <li key={entry.id} className="flex flex-1 items-center gap-1">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div
                className={cn(
                  'h-0.5 w-full rounded-full transition-colors duration-300',
                  isDone && 'bg-success',
                  isActive && 'bg-accent',
                  isPending && 'bg-surface-3',
                  failed && current === entryIndex && 'bg-danger'
                )}
              >
                {isActive && (
                  <div
                    className="h-full w-full origin-left rounded-full bg-accent"
                    style={{ animation: 'var(--animate-indeterminate)' }}
                  />
                )}
              </div>
              <span
                className={cn(
                  'flex items-center gap-1 truncate text-[0.65rem] font-medium transition-colors duration-300',
                  isDone && 'text-success',
                  isActive && 'text-accent',
                  isPending && 'text-muted',
                  failed && current === entryIndex && 'text-danger'
                )}
              >
                {isDone && <Check className="size-2.5 shrink-0" strokeWidth={3.5} aria-hidden />}
                {entry.label}
              </span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/* ------------------------------------------------------------------ *
 * Metrics
 * ------------------------------------------------------------------ */

interface MetricSpec {
  key: keyof TaskMetrics
  label: string
  tone?: string
}

const METRIC_SPECS: MetricSpec[] = [
  { key: 'resolved', label: 'resolved' },
  { key: 'reused', label: 'reused', tone: 'text-info' },
  { key: 'downloaded', label: 'downloaded', tone: 'text-accent' },
  { key: 'added', label: 'added', tone: 'text-success' },
  { key: 'removed', label: 'removed', tone: 'text-danger' },
  { key: 'changed', label: 'changed', tone: 'text-warning' },
  { key: 'audited', label: 'audited' }
]

/** One animated counter. Text is written by GSAP, not by React. */
function Metric({ label, value, tone }: { label: string; value: number; tone?: string }) {
  const ref = useRef<HTMLSpanElement | null>(null)
  const previous = useRef(0)

  useEffect(() => {
    const element = ref.current
    if (!element) return

    if (prefersReducedMotion()) {
      element.textContent = formatCount(value)
      previous.current = value
      return
    }

    const proxy = { n: previous.current }
    const tween = gsap.to(proxy, {
      n: value,
      duration: 0.5,
      ease: EASE.out,
      onUpdate: () => {
        element.textContent = formatCount(Math.round(proxy.n))
      },
      onComplete: () => {
        previous.current = value
      }
    })
    return () => {
      tween.kill()
      previous.current = value
    }
  }, [value])

  return (
    <span className="inline-flex items-baseline gap-1">
      <span ref={ref} className={cn('tabular text-[0.78rem] font-semibold', tone ?? 'text-primary')}>
        0
      </span>
      <span className="text-[0.68rem] text-muted">{label}</span>
    </span>
  )
}

export function MetricsRow({ metrics, className }: { metrics: TaskMetrics; className?: string }) {
  const present = METRIC_SPECS.filter((spec) => metrics[spec.key] !== null)

  if (present.length === 0 && metrics.step === null) return null

  return (
    <div className={cn('flex flex-wrap items-baseline gap-x-4 gap-y-1', className)}>
      {metrics.step !== null && metrics.stepTotal !== null && (
        <span className="inline-flex items-baseline gap-1">
          <span className="tabular text-[0.78rem] font-semibold text-accent">
            {metrics.step}/{metrics.stepTotal}
          </span>
          <span className="text-[0.68rem] text-muted">steps</span>
        </span>
      )}
      {present.map((spec) => (
        <Metric
          key={spec.key}
          label={spec.label}
          value={(metrics[spec.key] as number) ?? 0}
          tone={spec.tone}
        />
      ))}
    </div>
  )
}
