import { create } from 'zustand'

export type ToastKind = 'success' | 'error' | 'info' | 'warning'

export interface Toast {
  id: number
  kind: ToastKind
  title: string
  description?: string
  /** ms before auto-dismiss; 0 keeps it until dismissed. */
  duration: number
}

interface ToastState {
  toasts: Toast[]
  push: (toast: Omit<Toast, 'id' | 'duration'> & { duration?: number }) => number
  dismiss: (id: number) => void
  clear: () => void
}

let nextId = 1

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],

  push: ({ duration = 4500, ...toast }) => {
    const id = nextId++
    set((state) => ({ toasts: [...state.toasts, { ...toast, id, duration }] }))

    if (duration > 0) {
      // The component also clears on unmount; this is the normal path.
      setTimeout(() => {
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }))
      }, duration)
    }
    return id
  },

  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] })
}))

/** Imperative helper so non-component code can raise a toast. */
export const toast = {
  success: (title: string, description?: string) =>
    useToastStore.getState().push({ kind: 'success', title, description }),
  error: (title: string, description?: string) =>
    useToastStore.getState().push({ kind: 'error', title, description, duration: 8000 }),
  info: (title: string, description?: string) =>
    useToastStore.getState().push({ kind: 'info', title, description }),
  warning: (title: string, description?: string) =>
    useToastStore.getState().push({ kind: 'warning', title, description, duration: 6000 })
}
