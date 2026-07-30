import { useEffect } from 'react'
import {
  AlertTriangle,
  ArrowUpCircle,
  Blocks,
  Boxes,
  Download,
  FileWarning,
  FolderTree,
  HardDrive,
  Play,
  RefreshCw,
  ShieldCheck,
  SquareTerminal,
  Zap
} from 'lucide-react'
import { formatBytes, formatRelativeTime } from '@/lib/format'
import { useRunAction } from '@/lib/actions'
import { useStaggerIn } from '@/lib/motion'
import { useNavStore } from '@/store/nav'
import { useProjectStore } from '@/store/project'
import { useSettingsStore } from '@/store/settings'
import { useIsBusy } from '@/store/tasks'
import { Badge, ManagerBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, StatCard } from '@/components/ui/Card'
import { EmptyState, Notice } from '@/components/ui/Empty'
import { Skeleton } from '@/components/ui/Progress'
import { PageHeader, SectionTitle } from '@/components/layout/PageHeader'
import { ManagerPicker } from '@/components/ManagerPicker'

export function Dashboard() {
  const project = useProjectStore((state) => state.project)
  const manager = useProjectStore((state) => state.manager)
  const outdated = useProjectStore((state) => state.outdated)
  const outdatedLoading = useProjectStore((state) => state.outdatedLoading)
  const audit = useProjectStore((state) => state.audit)
  const auditLoading = useProjectStore((state) => state.auditLoading)
  const nodeModulesSize = useProjectStore((state) => state.nodeModulesSize)
  const loadOutdated = useProjectStore((state) => state.loadOutdated)
  const loadAudit = useProjectStore((state) => state.loadAudit)
  const loadNodeModulesSize = useProjectStore((state) => state.loadNodeModulesSize)

  const managers = useSettingsStore((state) => state.managers)
  const go = useNavStore((state) => state.go)
  const runAction = useRunAction()
  const busy = useIsBusy()

  const gridRef = useStaggerIn('[data-stat]', { y: 12 }, [project?.path])

  // Kick off the slow probes once per project. They're independent, so one being
  // slow doesn't hold up the others.
  useEffect(() => {
    if (!project || !manager) return
    void loadNodeModulesSize()
    void loadOutdated()
    void loadAudit()
  }, [project?.path, manager, loadNodeModulesSize, loadOutdated, loadAudit])

  if (!project || !manager) return null

  const prodCount = project.dependencies.filter((dep) => dep.kind === 'prod').length
  const devCount = project.dependencies.filter((dep) => dep.kind === 'dev').length
  const missing = project.dependencies.filter(
    (dep) => !dep.local && dep.installedVersion === null
  ).length
  const runnableScripts = project.scripts.filter((script) => !script.lifecycle)
  const managerInfo = managers.find((entry) => entry.id === manager)

  const majorUpdates = outdated?.entries.filter((entry) => entry.severity === 'major').length ?? 0
  const vulnerabilities = audit?.summary?.total ?? null
  const criticalVulns = (audit?.summary?.critical ?? 0) + (audit?.summary?.high ?? 0)

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        title={project.name}
        description={project.description ?? 'No description in package.json.'}
        actions={
          <>
            <Button
              variant="primary"
              icon={<Download />}
              disabled={busy}
              onClick={() => void runAction({ type: 'install' })}
            >
              Install
            </Button>
            <Button variant="secondary" icon={<Blocks />} onClick={() => go('packages')}>
              Manage packages
            </Button>
          </>
        }
      >
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <ManagerBadge manager={manager} version={managerInfo?.version} />
          {project.version && (
            <Badge tone="neutral" size="xs" mono>
              v{project.version}
            </Badge>
          )}
          {project.private && (
            <Badge tone="neutral" size="xs">
              private
            </Badge>
          )}
          {project.type && (
            <Badge tone="neutral" size="xs">
              {project.type === 'module' ? 'ESM' : 'CommonJS'}
            </Badge>
          )}
          {project.license && (
            <Badge tone="neutral" size="xs">
              {project.license}
            </Badge>
          )}
          {project.workspaces && (
            <Badge tone="info" size="xs" icon={<FolderTree />}>
              {project.workspaces.length} workspace globs
            </Badge>
          )}
          {project.packageManagerField && (
            <Badge tone="accent" size="xs" mono>
              packageManager: {project.packageManagerField}
            </Badge>
          )}
        </div>
      </PageHeader>

      {/* Warnings that need action before anything else makes sense. */}
      {!project.nodeModulesPresent && (
        <Notice tone="warning" icon={<AlertTriangle />} className="mb-4">
          <span className="font-medium">Dependencies aren't installed.</span> There's no{' '}
          <code className="font-mono">node_modules</code> directory in this project — run an install
          to get started.
        </Notice>
      )}

      {project.nodeModulesPresent && missing > 0 && (
        <Notice tone="warning" icon={<FileWarning />} className="mb-4">
          {missing} {missing === 1 ? 'dependency is' : 'dependencies are'} listed in package.json but
          missing from node_modules. An install will fix that.
        </Notice>
      )}

      {project.lockfiles.length > 1 && (
        <Notice tone="warning" icon={<AlertTriangle />} className="mb-4">
          <span className="font-medium">Multiple lockfiles found</span> (
          {project.lockfiles.map((lock) => lock.file).join(', ')}). Different managers disagree about
          your dependency tree — consider deleting the ones you don't use.
        </Notice>
      )}

      <div ref={gridRef} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div data-stat>
          <StatCard
            label="Dependencies"
            value={prodCount + devCount}
            hint={`${prodCount} prod · ${devCount} dev`}
            icon={<Boxes />}
          />
        </div>

        <div data-stat>
          {outdatedLoading ? (
            <Card>
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-7 w-14" />
              <Skeleton className="mt-2 h-3 w-24" />
            </Card>
          ) : (
            <StatCard
              label="Outdated"
              value={outdated?.problem ? '—' : (outdated?.entries.length ?? 0)}
              hint={
                outdated?.problem
                  ? 'Unavailable'
                  : majorUpdates > 0
                    ? `${majorUpdates} major ${majorUpdates === 1 ? 'update' : 'updates'}`
                    : 'All within range'
              }
              icon={<ArrowUpCircle />}
              tone={majorUpdates > 0 ? 'warning' : 'default'}
            />
          )}
        </div>

        <div data-stat>
          {auditLoading ? (
            <Card>
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-7 w-14" />
              <Skeleton className="mt-2 h-3 w-24" />
            </Card>
          ) : (
            <StatCard
              label="Vulnerabilities"
              value={vulnerabilities ?? '—'}
              hint={
                audit?.problem
                  ? 'Unavailable'
                  : criticalVulns > 0
                    ? `${criticalVulns} high or critical`
                    : vulnerabilities === 0
                      ? 'None found'
                      : 'Low severity only'
              }
              icon={<ShieldCheck />}
              tone={criticalVulns > 0 ? 'danger' : vulnerabilities === 0 ? 'success' : 'default'}
            />
          )}
        </div>

        <div data-stat>
          <StatCard
            label="node_modules"
            value={nodeModulesSize === null ? '—' : formatBytes(nodeModulesSize)}
            hint={project.nodeModulesPresent ? 'On disk' : 'Not installed'}
            icon={<HardDrive />}
          />
        </div>
      </div>

      {/* Manager choice */}
      <div className="mt-7">
        <SectionTitle
          title="Package manager"
          action={
            <span className="text-[0.7rem] text-muted">
              {project.detectedManagers.length > 0
                ? `Detected from ${project.lockfiles.map((l) => l.file).join(', ')}`
                : 'No lockfile found'}
            </span>
          }
        />
        <ManagerPicker />
      </div>

      {/* Quick actions */}
      <div className="mt-7 grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader
            icon={<Zap />}
            title="Quick actions"
            description="The commands you reach for most, run with the selected manager."
          />
          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              icon={<Download />}
              disabled={busy}
              onClick={() => void runAction({ type: 'install' })}
            >
              Install
            </Button>
            <Button
              variant="secondary"
              icon={<RefreshCw />}
              disabled={busy}
              onClick={() => void runAction({ type: 'install', frozen: true })}
            >
              Clean install
            </Button>
            <Button
              variant="secondary"
              icon={<ArrowUpCircle />}
              disabled={busy}
              onClick={() => void runAction({ type: 'update' })}
            >
              Update all
            </Button>
            <Button
              variant="secondary"
              icon={<ShieldCheck />}
              disabled={busy}
              onClick={() => void runAction({ type: 'audit' })}
            >
              Audit
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={<SquareTerminal />}
            title="Scripts"
            description={
              runnableScripts.length > 0
                ? `${runnableScripts.length} runnable ${runnableScripts.length === 1 ? 'script' : 'scripts'} in package.json.`
                : 'No scripts defined in package.json.'
            }
            action={
              runnableScripts.length > 3 ? (
                <Button size="sm" variant="ghost" onClick={() => go('scripts')}>
                  See all
                </Button>
              ) : undefined
            }
          />

          {runnableScripts.length === 0 ? (
            <EmptyState compact icon={<SquareTerminal />} title="Nothing to run" />
          ) : (
            <ul className="mt-3 space-y-1.5">
              {runnableScripts.slice(0, 4).map((script) => (
                <li
                  key={script.name}
                  className="flex items-center gap-2 rounded-lg border border-subtle bg-surface-2 px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-[0.75rem] font-medium text-primary">
                      {script.name}
                    </p>
                    <p className="truncate font-mono text-[0.68rem] text-muted">{script.command}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Play />}
                    disabled={busy}
                    onClick={() => void runAction({ type: 'script', name: script.name })}
                  >
                    Run
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Lockfiles */}
      {project.lockfiles.length > 0 && (
        <div className="mt-7">
          <SectionTitle title="Lockfiles" />
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {project.lockfiles.map((lock) => (
              <Card key={lock.file} className="flex items-center gap-3">
                <ManagerBadge manager={lock.manager} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[0.72rem] text-primary">{lock.file}</p>
                  <p className="text-[0.68rem] text-muted">
                    {formatBytes(lock.size)} · {formatRelativeTime(lock.mtime)}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Engines */}
      {project.engines && (
        <div className="mt-7">
          <SectionTitle title="Engines" />
          <Card className="flex flex-wrap gap-2">
            {Object.entries(project.engines).map(([name, range]) => (
              <Badge key={name} tone="neutral" mono>
                {name} {range}
              </Badge>
            ))}
          </Card>
        </div>
      )}

      <div className="h-6" />
    </div>
  )
}
