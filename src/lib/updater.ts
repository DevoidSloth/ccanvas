import { create } from 'zustand'
import { isTauri } from './backend'
import type { Update } from '@tauri-apps/plugin-updater'

// Desktop self-update. Asks the ccanvas update server (tauri.conf.json →
// plugins.updater) whether a newer signed release exists, downloads it in the
// background, then waits for the user to choose when to restart — a restart
// ends every running shell and agent, so it is never done unasked.

const RECHECK_MS = 6 * 60 * 60 * 1000

export type UpdateStatus =
  | 'idle' // nothing checked yet
  | 'checking'
  | 'downloading'
  | 'ready' // downloaded; install() applies it and restarts
  | 'current' // last check found nothing newer
  | 'error' // last check failed (offline, server down, bad signature…)

type UpdateState = {
  status: UpdateStatus
  /** version that is downloaded and ready to install */
  ready: string | null
  /** release notes for that version */
  notes: string
  installing: boolean
  /** the corner card was dismissed with "Later" (the top-bar button stays) */
  dismissed: boolean
  checkNow: () => Promise<void>
  install: () => Promise<void>
  dismiss: () => void
}

let pending: Update | null = null
let inflight: Promise<void> | null = null

/** Desktop builds can update themselves; the browser build can't. */
export const canUpdate = () => isTauri()

export const useUpdate = create<UpdateState>((set, get) => ({
  status: 'idle',
  ready: null,
  notes: '',
  installing: false,
  dismissed: false,
  checkNow: () => {
    if (!canUpdate() || pending) return Promise.resolve() // downloaded; waiting on the user
    // a check already running (e.g. the background one) is shared, not restarted
    inflight ??= runCheck(set).finally(() => {
      inflight = null
    })
    return inflight
  },
  install: async () => {
    if (!pending || get().installing) return
    set({ installing: true })
    try {
      // on Windows this hands over to the installer and exits the app
      await pending.install()
      const { relaunch } = await import('@tauri-apps/plugin-process')
      await relaunch()
    } catch (err) {
      console.error('[ccanvas] update install failed', err)
      set({ installing: false })
    }
  },
  dismiss: () => set({ dismissed: true }),
}))

async function runCheck(set: (p: Partial<UpdateState>) => void) {
  set({ status: 'checking' })
  try {
    const { check } = await import('@tauri-apps/plugin-updater')
    const update = await check()
    if (!update) {
      set({ status: 'current' })
      return
    }
    set({ status: 'downloading' })
    await update.download()
    pending = update
    set({ status: 'ready', ready: update.version, notes: update.body ?? '', dismissed: false })
  } catch (err) {
    console.warn('[ccanvas] update check failed', err)
    set({ status: 'error' })
  }
}

/**
 * ccanvas → Check for Updates… in the menu bar: check now (or reuse a download
 * that's already waiting) and answer with a native dialog — offer to restart
 * into the new version, or say it's up to date / couldn't check.
 */
export async function checkForUpdatesFromMenu() {
  if (!canUpdate()) return
  const { ask, message } = await import('@tauri-apps/plugin-dialog')
  await useUpdate.getState().checkNow()
  const s = useUpdate.getState()
  if (s.status === 'ready' && s.ready) {
    const restart = await ask(
      `ccanvas ${s.ready} is ready to install.\n\nRestarting ends running terminals; Claude agents resume their sessions.`,
      { title: 'Update available', kind: 'info', okLabel: 'Restart to Update', cancelLabel: 'Later' },
    )
    if (restart) await s.install()
  } else if (s.status === 'current') {
    const { getVersion } = await import('@tauri-apps/api/app')
    await message(`ccanvas ${await getVersion()} is the newest version.`, {
      title: "You're up to date",
      kind: 'info',
    })
  } else {
    await message("Couldn't reach the update server. Check your connection and try again.", {
      title: 'Update check failed',
      kind: 'warning',
    })
  }
}

/** Start checking for updates in the background (desktop release builds only). */
export function startUpdateChecks() {
  if (!canUpdate() || import.meta.env.DEV) return
  const check = () => void useUpdate.getState().checkNow()
  check()
  setInterval(check, RECHECK_MS)
}
