import { create } from 'zustand'
import type {
  AuditResult,
  OutdatedResult,
  PackageManagerId,
  ProjectInfo,
  ProjectScanResult
} from '@shared/types'

interface ProjectState {
  project: ProjectInfo | null
  /** Manager selected for this session; defaults to the project's suggestion. */
  manager: PackageManagerId | null
  loading: boolean
  /** Message from a failed open attempt, shown on the picker screen. */
  problem: string | null

  outdated: OutdatedResult | null
  outdatedLoading: boolean
  audit: AuditResult | null
  auditLoading: boolean
  nodeModulesSize: number | null

  pick: () => Promise<boolean>
  open: (path: string) => Promise<boolean>
  rescan: () => Promise<void>
  close: () => void
  setManager: (manager: PackageManagerId) => void
  clearProblem: () => void

  loadOutdated: () => Promise<void>
  loadAudit: () => Promise<void>
  loadNodeModulesSize: () => Promise<void>
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  project: null,
  manager: null,
  loading: false,
  problem: null,
  outdated: null,
  outdatedLoading: false,
  audit: null,
  auditLoading: false,
  nodeModulesSize: null,

  pick: async () => {
    set({ loading: true, problem: null })
    try {
      return adopt(set, await window.pkgpilot.project.pick())
    } catch (error) {
      set({ problem: messageOf(error) })
      return false
    } finally {
      set({ loading: false })
    }
  },

  open: async (path) => {
    set({ loading: true, problem: null })
    try {
      return adopt(set, await window.pkgpilot.project.open(path))
    } catch (error) {
      set({ problem: messageOf(error) })
      return false
    } finally {
      set({ loading: false })
    }
  },

  rescan: async () => {
    const current = get().project
    if (!current) return
    try {
      const result = await window.pkgpilot.project.rescan(current.path)
      if (result.ok) {
        // Keep the manager the user picked; only the project data is refreshed.
        set({ project: result.project })
      } else {
        set({ problem: result.message })
      }
    } catch (error) {
      set({ problem: messageOf(error) })
    }
  },

  close: () => {
    set({
      project: null,
      manager: null,
      outdated: null,
      audit: null,
      nodeModulesSize: null,
      problem: null
    })
  },

  setManager: (manager) => set({ manager }),
  clearProblem: () => set({ problem: null }),

  loadOutdated: async () => {
    const { project, manager } = get()
    if (!project || !manager) return
    set({ outdatedLoading: true })
    try {
      set({ outdated: (await window.pkgpilot.analysis.outdated(manager, project.path)) as OutdatedResult })
    } catch (error) {
      set({ outdated: { entries: [], problem: messageOf(error), raw: '' } })
    } finally {
      set({ outdatedLoading: false })
    }
  },

  loadAudit: async () => {
    const { project, manager } = get()
    if (!project || !manager) return
    set({ auditLoading: true })
    try {
      set({ audit: (await window.pkgpilot.analysis.audit(manager, project.path)) as AuditResult })
    } catch (error) {
      set({ audit: { summary: null, problem: messageOf(error), raw: '' } })
    } finally {
      set({ auditLoading: false })
    }
  },

  loadNodeModulesSize: async () => {
    const { project } = get()
    if (!project) return
    try {
      set({ nodeModulesSize: await window.pkgpilot.project.nodeModulesSize(project.path) })
    } catch {
      set({ nodeModulesSize: null })
    }
  }
}))

function adopt(
  set: (partial: Partial<ProjectState>) => void,
  result: ProjectScanResult
): boolean {
  if (!result.ok) {
    // A cancelled picker isn't an error worth showing.
    set({ problem: result.code === 'cancelled' ? null : result.message })
    return false
  }
  set({
    project: result.project,
    manager: result.project.suggestedManager,
    problem: null,
    outdated: null,
    audit: null,
    nodeModulesSize: null
  })
  return true
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
