import { useEffect, useState } from 'react'
import {
  ChevronDown,
  FolderOpen,
  Minus,
  Monitor,
  Moon,
  RefreshCw,
  Square,
  Sun,
  X
} from 'lucide-react'
import type { WindowState } from '@shared/ipc'
import type { ThemeMode } from '@shared/types'
import { shortenPath } from '@/lib/format'
import { useProjectStore } from '@/store/project'
import { useSettingsStore } from '@/store/settings'
import { useRunningCount } from '@/store/tasks'
import { IconButton } from '@/components/ui/Button'
import { StatusDot } from '@/components/ui/Badge'
import { Tooltip } from '@/components/ui/Tooltip'

const THEME_ORDER: ThemeMode[] = ['dark', 'light', 'system']
const THEME_ICON = { dark: Moon, light: Sun, system: Monitor } as const
const THEME_LABEL = { dark: 'Dark theme', light: 'Light theme', system: 'Follow system theme' } as const

/**
 * Custom title bar.
 *
 * The whole strip is a drag region except for the controls, which opt out via
 * `.app-no-drag` — without that you can't click anything up here, because the
 * OS swallows the press to move the window.
 */
export function TitleBar() {
  const [windowState, setWindowState] = useState<WindowState | null>(null)
  // Selector-scoped subscriptions: reading the whole store here would re-render
  // the title bar on every log line that touches an unrelated slice.
  const settings = useSettingsStore((state) => state.settings)
  const patch = useSettingsStore((state) => state.patch)
  const project = useProjectStore((state) => state.project)
  const rescan = useProjectStore((state) => state.rescan)
  const close = useProjectStore((state) => state.close)
  const running = useRunningCount()

  useEffect(() => {
    void window.pkgpilot.window.state().then(setWindowState)
    return window.pkgpilot.window.onStateChanged(setWindowState)
  }, [])

  const isMac = windowState?.platform === 'darwin'
  const ThemeIcon = THEME_ICON[settings.theme]

  const cycleTheme = (): void => {
    const index = THEME_ORDER.indexOf(settings.theme)
    void patch({ theme: THEME_ORDER[(index + 1) % THEME_ORDER.length] })
  }

  return (
    <header
      className="app-drag relative z-30 flex shrink-0 items-center gap-3 border-b border-subtle bg-surface-1 px-3"
      style={{ height: 'var(--app-titlebar-height)' }}
    >
      {/* Leaves room for the macOS traffic lights, which we don't draw. */}
      {isMac && <div className="w-[68px] shrink-0" aria-hidden />}

      <div className="flex min-w-0 flex-1 items-center gap-2">
        {project ? (
          <>
            <span className="truncate text-[0.8rem] font-semibold text-primary">{project.name}</span>
            {project.version && (
              <span className="shrink-0 font-mono text-[0.7rem] text-muted">v{project.version}</span>
            )}
            {project.gitBranch && (
              <span className="hidden shrink-0 items-center gap-1 rounded-full border border-subtle bg-surface-2 px-2 py-0.5 text-[0.65rem] text-secondary sm:inline-flex">
                {project.gitBranch}
              </span>
            )}
            <span className="hidden truncate text-[0.7rem] text-muted lg:inline">
              {shortenPath(project.path, 2)}
            </span>
          </>
        ) : (
          <span className="text-[0.8rem] font-semibold text-secondary">PkgPilot</span>
        )}
      </div>

      <div className="app-no-drag flex shrink-0 items-center gap-1">
        {running > 0 && (
          <Tooltip content={`${running} command${running === 1 ? '' : 's'} running`}>
            <span className="mr-1 inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft px-2.5 py-1 text-[0.69rem] font-semibold text-accent">
              <StatusDot status="running" />
              {running}
            </span>
          </Tooltip>
        )}

        {project && (
          <>
            <Tooltip content="Rescan project">
              <IconButton label="Rescan project" size="sm" onClick={() => void rescan()}>
                <RefreshCw />
              </IconButton>
            </Tooltip>
            <Tooltip content="Close project">
              <IconButton label="Close project" size="sm" onClick={close}>
                <FolderOpen />
              </IconButton>
            </Tooltip>
          </>
        )}

        <Tooltip content={THEME_LABEL[settings.theme]}>
          <IconButton label={THEME_LABEL[settings.theme]} size="sm" onClick={cycleTheme}>
            <ThemeIcon />
          </IconButton>
        </Tooltip>

        {/* Windows and Linux get our own window buttons; macOS keeps its own. */}
        {windowState && !isMac && (
          <div className="ml-1 flex items-center gap-0.5 border-l border-subtle pl-1">
            <IconButton
              label="Minimize"
              size="sm"
              onClick={() => void window.pkgpilot.window.control('minimize')}
            >
              <Minus />
            </IconButton>
            <IconButton
              label={windowState.maximized ? 'Restore' : 'Maximize'}
              size="sm"
              onClick={() => void window.pkgpilot.window.control('toggle-maximize')}
            >
              {windowState.maximized ? <ChevronDown /> : <Square className="!size-3.5" />}
            </IconButton>
            <IconButton
              label="Close"
              size="sm"
              className="hover:!bg-danger hover:!text-white"
              onClick={() => void window.pkgpilot.window.control('close')}
            >
              <X />
            </IconButton>
          </div>
        )}
      </div>
    </header>
  )
}
