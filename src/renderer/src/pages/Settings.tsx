import { useEffect, useState } from 'react'
import {
  Cpu,
  Gauge,
  Info,
  Monitor,
  Moon,
  Package,
  RefreshCw,
  RotateCcw,
  Sun,
  TerminalSquare
} from 'lucide-react'
import type { PackageManagerId, SystemInfo, ThemeMode } from '@shared/types'
import { PACKAGE_MANAGER_IDS } from '@shared/types'
import { useSettingsStore } from '@/store/settings'
import { confirm } from '@/store/confirm'
import { ManagerBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Empty'
import { SegmentedControl, Select, Toggle } from '@/components/ui/Input'
import { PageHeader } from '@/components/layout/PageHeader'

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: React.ReactNode }[] = [
  { value: 'dark', label: 'Dark', icon: <Moon /> },
  { value: 'light', label: 'Light', icon: <Sun /> },
  { value: 'system', label: 'System', icon: <Monitor /> }
]

export function Settings() {
  const settings = useSettingsStore((state) => state.settings)
  const managers = useSettingsStore((state) => state.managers)
  const patch = useSettingsStore((state) => state.patch)
  const reset = useSettingsStore((state) => state.reset)
  const refreshManagers = useSettingsStore((state) => state.refreshManagers)

  const [system, setSystem] = useState<SystemInfo | null>(null)
  const [detecting, setDetecting] = useState(false)

  useEffect(() => {
    void window.pkgpilot.system.info().then(setSystem)
  }, [])

  const rescan = async (): Promise<void> => {
    setDetecting(true)
    try {
      await refreshManagers(true)
    } finally {
      setDetecting(false)
    }
  }

  const resetAll = async (): Promise<void> => {
    const confirmed = await confirm({
      title: 'Reset all settings?',
      description: 'Every preference goes back to its default, and the recent projects list is cleared.',
      confirmLabel: 'Reset settings',
      tone: 'danger'
    })
    if (confirmed) await reset()
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Settings"
        description="Preferences are stored locally and apply to every project."
        actions={
          <Button variant="ghost" icon={<RotateCcw />} onClick={() => void resetAll()}>
            Reset all
          </Button>
        }
      />

      <div className="space-y-3">
        {/* Appearance */}
        <Card>
          <CardHeader icon={<Sun />} title="Appearance" description="Theme and text size." />
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-primary">Theme</p>
                <p className="mt-0.5 text-xs text-muted">
                  "System" follows your OS light/dark setting.
                </p>
              </div>
              <SegmentedControl
                value={settings.theme}
                onChange={(theme) => void patch({ theme })}
                options={THEME_OPTIONS}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-primary">Text size</p>
                <p className="mt-0.5 text-xs text-muted">Scales the whole interface.</p>
              </div>
              <Select
                value={String(settings.fontScale)}
                onChange={(event) => void patch({ fontScale: Number(event.target.value) })}
                className="w-32"
                options={[
                  { value: '0.9', label: 'Small' },
                  { value: '1', label: 'Default' },
                  { value: '1.1', label: 'Large' },
                  { value: '1.25', label: 'Larger' }
                ]}
              />
            </div>

            <Toggle
              checked={settings.reducedMotion}
              onChange={(reducedMotion) => void patch({ reducedMotion })}
              label="Reduce motion"
              description="Disables entrance animations and progress easing. Your OS setting is respected regardless."
            />
          </div>
        </Card>

        {/* Behaviour */}
        <Card>
          <CardHeader
            icon={<Gauge />}
            title="Behaviour"
            description="How PkgPilot runs commands and handles their results."
          />
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-primary">Default package manager</p>
                <p className="mt-0.5 text-xs text-muted">
                  Used when a project has no lockfile and no <code className="font-mono">packageManager</code> field.
                </p>
              </div>
              <Select
                value={settings.defaultManager}
                onChange={(event) =>
                  void patch({ defaultManager: event.target.value as PackageManagerId })
                }
                className="w-32"
                options={PACKAGE_MANAGER_IDS.map((id) => ({
                  value: id,
                  label: id,
                  disabled: !managers.find((m) => m.id === id)?.installed
                }))}
              />
            </div>

            <Toggle
              checked={settings.confirmDestructive}
              onChange={(confirmDestructive) => void patch({ confirmDestructive })}
              label="Confirm destructive commands"
              description="Asks before removing packages, cleaning the cache, or applying audit fixes."
            />

            <Toggle
              checked={settings.autoRescan}
              onChange={(autoRescan) => void patch({ autoRescan })}
              label="Rescan after changes"
              description="Re-reads package.json and node_modules when a command that changes dependencies succeeds."
            />

            <Toggle
              checked={settings.keepFinishedTasks}
              onChange={(keepFinishedTasks) => void patch({ keepFinishedTasks })}
              label="Keep finished commands"
              description="Leaves completed commands in the Terminal page instead of clearing them automatically."
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm text-primary">Output buffer</p>
                <p className="mt-0.5 text-xs text-muted">
                  Lines kept per command. Higher values use more memory on very noisy builds.
                </p>
              </div>
              <Select
                value={String(settings.logBufferSize)}
                onChange={(event) => void patch({ logBufferSize: Number(event.target.value) })}
                className="w-32"
                options={[
                  { value: '1000', label: '1,000' },
                  { value: '5000', label: '5,000' },
                  { value: '15000', label: '15,000' },
                  { value: '50000', label: '50,000' }
                ]}
              />
            </div>
          </div>
        </Card>

        {/* Managers */}
        <Card>
          <CardHeader
            icon={<Package />}
            title="Detected package managers"
            description="Probed by running each binary with --version on the resolved PATH."
            action={
              <Button
                size="sm"
                variant="secondary"
                icon={<RefreshCw className={detecting ? 'animate-spin' : undefined} />}
                disabled={detecting}
                onClick={() => void rescan()}
              >
                Re-detect
              </Button>
            }
          />

          <ul className="mt-3.5 space-y-2">
            {managers.map((manager) => (
              <li
                key={manager.id}
                className="flex flex-wrap items-center gap-2.5 rounded-control border border-subtle bg-surface-2 p-2.5"
              >
                <ManagerBadge manager={manager.id} version={manager.version} />
                <div className="min-w-0 flex-1">
                  {manager.installed ? (
                    <code
                      data-selectable
                      className="block truncate font-mono text-[0.68rem] text-muted"
                      title={manager.path ?? undefined}
                    >
                      {manager.path ?? 'found on PATH'}
                    </code>
                  ) : (
                    <>
                      <p className="text-[0.72rem] text-secondary">Not installed</p>
                      <code
                        data-selectable
                        className="block truncate font-mono text-[0.68rem] text-muted"
                      >
                        {manager.installHint}
                      </code>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>

        {/* Environment */}
        <Card>
          <CardHeader
            icon={<Cpu />}
            title="Environment"
            description="What PkgPilot resolved at startup."
          />

          {system ? (
            <>
              <dl className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2 text-[0.75rem] sm:grid-cols-3">
                {[
                  ['App', system.appVersion],
                  ['Platform', `${system.platform} ${system.arch}`],
                  ['Node', system.nodeVersion],
                  ['Electron', system.electronVersion],
                  ['Chromium', system.chromeVersion]
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[0.65rem] uppercase tracking-[0.08em] text-muted">{label}</dt>
                    <dd className="font-mono text-primary">{value}</dd>
                  </div>
                ))}
              </dl>

              <div className="mt-4">
                <p className="mb-1.5 flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-muted">
                  <TerminalSquare className="size-3.5" aria-hidden />
                  Resolved PATH
                </p>
                <div className="max-h-32 overflow-y-auto rounded-lg border border-subtle bg-surface-2 p-2">
                  <ul className="space-y-0.5">
                    {system.resolvedPath.split(/[:;]/).filter(Boolean).map((entry, index) => (
                      <li
                        key={`${entry}-${index}`}
                        data-selectable
                        className="truncate font-mono text-[0.68rem] text-secondary"
                      >
                        {entry}
                      </li>
                    ))}
                  </ul>
                </div>
                <Notice tone="info" icon={<Info />} className="mt-2">
                  A GUI app doesn't inherit your terminal's PATH, so PkgPilot asks your login shell
                  for it at startup. If a manager works in your terminal but shows as missing here,
                  this list is the place to look.
                </Notice>
              </div>
            </>
          ) : (
            <p className="mt-3 text-xs text-muted">Loading…</p>
          )}
        </Card>
      </div>

      <div className="h-6" />
    </div>
  )
}
