import { create } from 'zustand'

export interface ConfirmRequest {
  title: string
  description?: string
  /** Command line we're about to run, shown verbatim so there are no surprises. */
  command?: string
  confirmLabel?: string
  tone?: 'danger' | 'accent' | 'warning'
  /** Extra warning shown in a callout. */
  warning?: string
}

interface ConfirmState {
  request: (ConfirmRequest & { id: number }) | null
  resolve: ((confirmed: boolean) => void) | null
  ask: (request: ConfirmRequest) => Promise<boolean>
  answer: (confirmed: boolean) => void
}

let nextId = 1

/**
 * Promise-based confirmation.
 *
 * Callers `await confirm({...})` and get a boolean, which keeps the decision
 * inline with the action instead of splitting it across a modal's callbacks.
 */
export const useConfirmStore = create<ConfirmState>((set, get) => ({
  request: null,
  resolve: null,

  ask: (request) =>
    new Promise<boolean>((resolve) => {
      // A second prompt while one is open would orphan the first promise, so the
      // pending one is answered `false` before being replaced.
      get().resolve?.(false)
      set({ request: { ...request, id: nextId++ }, resolve })
    }),

  answer: (confirmed) => {
    get().resolve?.(confirmed)
    set({ request: null, resolve: null })
  }
}))

export function confirm(request: ConfirmRequest): Promise<boolean> {
  return useConfirmStore.getState().ask(request)
}
