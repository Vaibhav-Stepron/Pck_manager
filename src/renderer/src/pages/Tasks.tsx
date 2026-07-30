import { Ban, Eraser, Terminal } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useStaggerIn } from '@/lib/motion'
import { useTasksStore } from '@/store/tasks'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/Empty'
import { PageHeader } from '@/components/layout/PageHeader'
import { TaskCard } from '@/components/tasks/TaskCard'

/**
 * Full command history with live output.
 *
 * Newest first: when something is running, that's what you came here to look at.
 */
export function Tasks() {
  const tasks = useTasksStore((state) => state.tasks)
  const activeTaskId = useTasksStore((state) => state.activeTaskId)
  const cancel = useTasksStore((state) => state.cancel)
  const clearFinished = useTasksStore((state) => state.clearFinished)

  const ordered = [...tasks].reverse()
  const running = tasks.filter((task) => task.status === 'running' || task.status === 'pending')
  const finished = tasks.length - running.length

  const listRef = useStaggerIn('[data-task]', { y: 10, stagger: 0.04 }, [tasks.length])

  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader
        title="Terminal"
        description="Every command PkgPilot has run this session, with its full output."
        actions={
          <>
            {running.length > 0 && (
              <Button
                variant="outline"
                icon={<Ban />}
                onClick={() => {
                  for (const task of running) void cancel(task.id)
                }}
              >
                Cancel all
              </Button>
            )}
            {finished > 0 && (
              <Button variant="ghost" icon={<Eraser />} onClick={() => void clearFinished()}>
                Clear finished ({finished})
              </Button>
            )}
          </>
        }
      />

      {tasks.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={<Terminal />}
            title="No commands yet"
            description="Run an install, a script, or anything from the Package Manager page and its output will appear here in real time."
          />
        </Card>
      ) : (
        <div ref={listRef} className="space-y-3">
          {ordered.map((task) => (
            <div key={task.id} data-task>
              <TaskCard
                task={task}
                // Expand whatever the user navigated here to see, and anything
                // still producing output.
                defaultExpanded={
                  task.id === activeTaskId || task.status === 'running' || task.status === 'pending'
                }
                className={cn(task.id === activeTaskId && 'ring-1 ring-accent/30')}
              />
            </div>
          ))}
        </div>
      )}

      <div className="h-6" />
    </div>
  )
}
