import { useEffect, useRef } from 'react'
import { cn } from '@/lib/cn'
import { animatePageIn } from '@/lib/motion'
import { useNavStore } from '@/store/nav'
import { useProjectStore } from '@/store/project'
import { useSettingsStore } from '@/store/settings'
import { initTaskBridge, useTasksStore } from '@/store/tasks'
import { ConfirmHost } from '@/components/ConfirmHost'
import { Sidebar } from '@/components/layout/Sidebar'
import { TitleBar } from '@/components/layout/TitleBar'
import { TaskDock, TaskErrorBanner } from '@/components/tasks/TaskDock'
import { Toaster } from '@/components/ui/Toaster'
import { Dashboard } from '@/pages/Dashboard'
import { Dependencies } from '@/pages/Dependencies'
import { Onboarding } from '@/pages/Onboarding'
import { Packages } from '@/pages/Packages'
import { Scripts } from '@/pages/Scripts'
import { Settings } from '@/pages/Settings'
import { Tasks } from '@/pages/Tasks'

const PAGES = {
  dashboard: Dashboard,
  packages: Packages,
  dependencies: Dependencies,
  scripts: Scripts,
  tasks: Tasks,
  settings: Settings
} as const

export function App() {
  const loaded = useSettingsStore((state) => state.loaded)
  const load = useSettingsStore((state) => state.load)
  const adopt = useSettingsStore((state) => state.adopt)
  const setSystemDark = useSettingsStore((state) => state.setSystemDark)

  const project = useProjectStore((state) => state.project)
  const view = useNavStore((state) => state.view)
  const go = useNavStore((state) => state.go)
  const hydrate = useTasksStore((state) => state.hydrate)

  // Bootstrap: settings, detected managers, and any tasks already in flight (a
  // dev-server reload during an install must not orphan the console).
  useEffect(() => {
    void load()
    void hydrate()
  }, [load, hydrate])

  // Main broadcasts settings changes — including when the OS theme flips while
  // the preference is "system".
  useEffect(() => window.pkgpilot.settings.onChanged(adopt), [adopt])

  useEffect(() => initTaskBridge(), [])

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent): void => setSystemDark(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [setSystemDark])

  // Closing a project returns to the picker, so the sidebar can't be left
  // pointing at a page that has nothing to show.
  useEffect(() => {
    if (!project && view !== 'settings') go('dashboard')
  }, [project, view, go])

  if (!loaded) return <SplashScreen />

  return (
    <div className="flex h-full flex-col overflow-hidden bg-base">
      <TitleBar />

      <div className="relative z-10 flex min-h-0 flex-1">
        {project && <Sidebar />}

        <main className="relative flex min-w-0 flex-1 flex-col">
          <TaskErrorBanner />

          {project ? (
            <>
              <PageContainer view={view} />
              <TaskDock />
            </>
          ) : view === 'settings' ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
              <div className="content-measure">
                <Settings />
              </div>
            </div>
          ) : (
            <Onboarding />
          )}
        </main>
      </div>

      <Toaster />
      <ConfirmHost />
    </div>
  )
}

/**
 * Scroll container for a page, re-animated whenever the view changes.
 *
 * The `key` forces a remount per view so each page runs its own entrance
 * animation and resets its scroll position, which is what you want when
 * switching between unrelated screens.
 */
function PageContainer({ view }: { view: keyof typeof PAGES }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const Page = PAGES[view]

  useEffect(() => {
    const tween = animatePageIn(ref.current)
    return () => {
      tween?.kill()
    }
  }, [view])

  return (
    <div
      key={view}
      ref={ref}
      className={cn('min-h-0 flex-1 overflow-y-auto px-6 py-6')}
      style={{ opacity: 0 }}
    >
      <div className="content-measure">
        <Page />
      </div>
    </div>
  )
}

function SplashScreen() {
  return (
    <div className="grid h-full place-items-center bg-base">
      <div className="flex flex-col items-center gap-3">
        <span
          className="size-11 rounded-panel bg-accent"
          style={{ animation: 'var(--animate-breathe)' }}
          aria-hidden
        />
        <p className="text-xs text-muted">Starting PkgPilot…</p>
      </div>
    </div>
  )
}
