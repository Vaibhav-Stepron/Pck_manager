import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Clipboard, ClipboardCheck, Filter } from 'lucide-react'
import type { LogLine } from '@shared/types'
import { cn } from '@/lib/cn'
import { formatTimeOfDay } from '@/lib/format'
import { Button, IconButton } from '@/components/ui/Button'
import { Tooltip } from '@/components/ui/Tooltip'

/**
 * Number of lines we actually put in the DOM.
 *
 * The store keeps up to `logBufferSize` (5000 by default) so the text stays
 * copyable, but mounting 5000 elements makes scrolling stutter. Rendering the
 * most recent slice keeps the view responsive; the header says when it's
 * truncated so nobody thinks output went missing.
 */
const RENDER_WINDOW = 1200

const STREAM_STYLES = {
  stdout: 'text-log-stdout',
  stderr: 'text-log-stderr',
  system: 'text-log-system font-medium'
} as const

export function LogView({
  logs,
  running,
  className,
  emptyHint = 'Waiting for output…'
}: {
  logs: LogLine[]
  running: boolean
  className?: string
  emptyHint?: string
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [follow, setFollow] = useState(true)
  const [showTimestamps, setShowTimestamps] = useState(false)
  const [errorsOnly, setErrorsOnly] = useState(false)
  const [copied, setCopied] = useState(false)

  const filtered = errorsOnly ? logs.filter((line) => line.stream !== 'stdout') : logs
  const truncated = Math.max(0, filtered.length - RENDER_WINDOW)
  const visible = truncated > 0 ? filtered.slice(truncated) : filtered

  /**
   * Auto-scroll, but only while the user is already at the bottom.
   *
   * Forcing the scroll unconditionally would yank the view away the moment
   * someone scrolls up to read an error in a still-running install.
   */
  useLayoutEffect(() => {
    const element = scrollRef.current
    if (!element || !follow) return
    element.scrollTop = element.scrollHeight
  }, [visible.length, follow])

  const onScroll = useCallback(() => {
    const element = scrollRef.current
    if (!element) return
    const distanceFromBottom = element.scrollHeight - element.scrollTop - element.clientHeight
    // A small threshold: sub-pixel rounding and the fade mask mean we're never
    // exactly at 0 when visually pinned to the bottom.
    setFollow(distanceFromBottom < 24)
  }, [])

  const jumpToLatest = useCallback(() => {
    const element = scrollRef.current
    if (!element) return
    element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' })
    setFollow(true)
  }, [])

  const copyAll = useCallback(() => {
    // Copies the full buffer, not just the rendered window.
    const text = filtered.map((line) => line.text).join('\n')
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  }, [filtered])

  const stderrCount = logs.filter((line) => line.stream === 'stderr').length

  return (
    <div className={cn('flex min-h-0 flex-col overflow-hidden rounded-control border border-subtle bg-surface-2', className)}>
      <div className="flex shrink-0 items-center gap-2 border-b border-subtle px-2.5 py-1.5">
        <span className="text-[0.68rem] font-medium uppercase tracking-[0.08em] text-muted">Output</span>
        <span className="tabular text-[0.68rem] text-muted">
          {filtered.length} {filtered.length === 1 ? 'line' : 'lines'}
          {truncated > 0 && ` · showing last ${RENDER_WINDOW}`}
        </span>

        <div className="ml-auto flex items-center gap-0.5">
          {stderrCount > 0 && (
            <Tooltip content={errorsOnly ? 'Show all output' : `Show only stderr (${stderrCount})`}>
              <IconButton
                label="Filter stderr"
                size="sm"
                active={errorsOnly}
                onClick={() => setErrorsOnly((value) => !value)}
              >
                <Filter />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip content={showTimestamps ? 'Hide timestamps' : 'Show timestamps'}>
            <IconButton
              label="Toggle timestamps"
              size="sm"
              active={showTimestamps}
              onClick={() => setShowTimestamps((value) => !value)}
              className="font-mono text-[0.6rem]"
            >
              <span aria-hidden>24h</span>
            </IconButton>
          </Tooltip>
          <Tooltip content={copied ? 'Copied' : 'Copy all output'}>
            <IconButton label="Copy output" size="sm" onClick={copyAll}>
              {copied ? <ClipboardCheck className="text-success" /> : <Clipboard />}
            </IconButton>
          </Tooltip>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={onScroll}
          data-selectable
          className="h-full overflow-y-auto overflow-x-auto px-2.5 py-2 font-mono text-[0.72rem] leading-[1.55]"
        >
          {visible.length === 0 ? (
            <p className="px-1 py-3 text-muted">
              {emptyHint}
              {running && <span className="ml-0.5 inline-block animate-caret">▌</span>}
            </p>
          ) : (
            visible.map((line) => (
              <div
                key={line.seq}
                className={cn('flex gap-2 whitespace-pre-wrap break-words', STREAM_STYLES[line.stream])}
                // Lets the browser skip layout for rows scrolled out of view,
                // which is what keeps a long log smooth without a virtualizer.
                style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 18px' }}
              >
                {showTimestamps && (
                  <span className="shrink-0 select-none text-muted/70">{formatTimeOfDay(line.ts)}</span>
                )}
                <span className="min-w-0 flex-1">{line.text || ' '}</span>
              </div>
            ))
          )}
          {running && visible.length > 0 && (
            <div className="text-accent">
              <span className="inline-block animate-caret">▌</span>
            </div>
          )}
        </div>

        {!follow && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2">
            <Button
              size="sm"
              variant="primary"
              icon={<ArrowDownToLine />}
              onClick={jumpToLatest}
              className="shadow-float"
            >
              Jump to latest
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
