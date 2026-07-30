import { useEffect, useRef } from 'react'
import {
  Blocks,
  LayoutDashboard,
  ListTree,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  SquareTerminal,
  Terminal
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { EASE, gsap, prefersReducedMotion } from '@/lib/motion'
import { useNavStore, type ViewId } from '@/store/nav'
import { useProjectStore } from '@/store/project'
import { useRunningCount } from '@/store/tasks'
import { IconButton } from '@/components/ui/Button'
import { Tooltip } from '@/components/ui/Tooltip'

interface NavItem {
  id: ViewId
  label: string
  icon: typeof LayoutDashboard
  hint: string
}

const ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, hint: 'Project overview and quick actions' },
  { id: 'packages', label: 'Package Manager', icon: Blocks, hint: 'Install, add, remove and update' },
  { id: 'dependencies', label: 'Dependencies', icon: ListTree, hint: 'Browse the dependency list' },
  { id: 'scripts', label: 'Scripts', icon: SquareTerminal, hint: 'Run package.json scripts' },
  { id: 'tasks', label: 'Terminal', icon: Terminal, hint: 'Live output from every command' },
  { id: 'settings', label: 'Settings', icon: Settings, hint: 'Preferences and detected managers' }
]

export function Sidebar() {
  const view = useNavStore((state) => state.view)
  const go = useNavStore((state) => state.go)
  const collapsed = useNavStore((state) => state.sidebarCollapsed)
  const toggle = useNavStore((state) => state.toggleSidebar)
  const setCollapsed = useNavStore((state) => state.setSidebarCollapsed)
  const project = useProjectStore((state) => state.project)
  const running = useRunningCount()

  const listRef = useRef<HTMLElement | null>(null)
  const indicatorRef = useRef<HTMLSpanElement | null>(null)

  // Auto-collapse on narrow windows. The user's manual choice is preserved when
  // the window is wide enough for either state to be reasonable.
  useEffect(() => {
    const query = window.matchMedia('(max-width: 1080px)')
    const apply = (event: MediaQueryList | MediaQueryListEvent): void => {
      if (event.matches) setCollapsed(true)
    }
    apply(query)
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [setCollapsed])

  /**
   * A single indicator element is moved between items rather than rendering one
   * per item — that's what makes the highlight appear to slide instead of
   * cross-fading, and it means only one element animates per navigation.
   */
  useEffect(() => {
    const list = listRef.current
    const indicator = indicatorRef.current
    if (!list || !indicator) return

    const active = list.querySelector<HTMLElement>(`[data-view="${view}"]`)
    if (!active) return

    const target = { top: active.offsetTop, height: active.offsetHeight }

    if (prefersReducedMotion()) {
      gsap.set(indicator, { ...target, opacity: 1 })
      return
    }

    const tween = gsap.to(indicator, {
      ...target,
      opacity: 1,
      duration: 0.34,
      ease: EASE.out,
      overwrite: 'auto'
    })
    return () => {
      tween.kill()
    }
  }, [view, collapsed])

  return (
    <nav
      className="relative z-20 flex shrink-0 flex-col border-r border-subtle bg-surface-1 transition-[width] duration-300 ease-out"
      style={{
        width: collapsed ? 'var(--app-sidebar-width-collapsed)' : 'var(--app-sidebar-width)'
      }}
      aria-label="Main navigation"
    >
      <div className={cn('flex items-center gap-2.5 px-3 py-4', collapsed && 'justify-center px-0')}>
        <span className="grid size-8 shrink-0 place-items-center rounded-control bg-accent text-accent-fg">
          <Terminal className="size-[1.05rem]" aria-hidden />
        </span>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight text-primary">PkgPilot</p>
            <p className="truncate text-[0.68rem] leading-tight text-muted">Package control panel</p>
          </div>
        )}
      </div>

      <div className="relative flex-1 overflow-y-auto px-2 pb-2">
        <span
          ref={indicatorRef}
          className="pointer-events-none absolute left-2 right-2 rounded-control border border-accent/25 bg-accent-soft opacity-0"
          aria-hidden
        />
        <ul ref={listRef as React.RefObject<HTMLUListElement>} className="relative space-y-0.5">
          {ITEMS.map((item) => {
            const active = item.id === view
            // Everything except Settings needs an open project to be meaningful.
            const disabled = !project && item.id !== 'settings'
            const badge = item.id === 'tasks' && running > 0 ? running : null

            const button = (
              <button
                type="button"
                data-view={item.id}
                disabled={disabled}
                aria-current={active ? 'page' : undefined}
                onClick={() => go(item.id)}
                className={cn(
                  'relative flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-[0.82rem] font-medium',
                  'transition-colors duration-150',
                  collapsed && 'justify-center px-0',
                  active ? 'text-accent' : 'text-secondary hover:text-primary',
                  disabled && 'pointer-events-none opacity-35'
                )}
              >
                <item.icon className="size-[1.05rem] shrink-0" aria-hidden />
                {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                {badge !== null && (
                  <span
                    className={cn(
                      'grid min-w-[1.15rem] shrink-0 place-items-center rounded-full bg-accent px-1 text-[0.62rem] font-bold text-accent-fg',
                      collapsed && 'absolute right-1.5 top-1'
                    )}
                  >
                    {badge}
                  </span>
                )}
              </button>
            )

            return (
              <li key={item.id}>
                {collapsed ? (
                  <Tooltip content={item.label} side="right" className="w-full">
                    {button}
                  </Tooltip>
                ) : (
                  button
                )}
              </li>
            )
          })}
        </ul>
      </div>

      <div className={cn('border-t border-subtle p-2', collapsed && 'flex justify-center')}>
        <IconButton
          label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          size="sm"
          onClick={toggle}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </IconButton>
      </div>
    </nav>
  )
}
