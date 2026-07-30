import type { PkgPilotApi } from '../../preload'

declare global {
  interface Window {
    /** Exposed by the preload script via contextBridge. */
    pkgpilot: PkgPilotApi
  }
}

export {}
