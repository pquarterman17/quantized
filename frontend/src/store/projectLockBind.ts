// "This project is now the current one": the one place its lock is taken, or,
// for a project this window only opened, only looked at. Every way a project
// becomes current calls it (File > Open and recents through
// lib/openWorkspaceReplace.ts, Undo/Redo through ./projectFollowsHistory.ts).

import { hasDesktopShell } from "../lib/desktopBridge";
import { classifyLock } from "../lib/lockState";
import { CHECKING_DRIVE, sayWhileSlow } from "../lib/slowStatus";
import type { ProjectIdentity } from "./project";
import { useProjectLock } from "./projectLock";
import { DETACHED_LOCK } from "./projectLockEpoch";
import { readOnlyOpenReason, unverifiedLockReason } from "./projectLockPaths";
import { toast } from "./toasts";
import { useApp } from "./useApp";

/** `stillCurrent` is asked after every wait: a later open, close or undo must
 *  never have this project's answer written over it. */
/** `quiet`: a second look (Ctrl+S), whose open has already said why it is read-only. */
export function bindProjectLock(project: ProjectIdentity, stillCurrent: () => boolean, quiet = false): Promise<void> {
  // The lock's own calls can wait on a slow drive, or on a release still on its way.
  return sayWhileSlow(bind(project, stillCurrent, quiet), CHECKING_DRIVE, useApp.getState);
}

async function bind({ name, path }: ProjectIdentity, stillCurrent: () => boolean, quiet: boolean): Promise<void> {
  if (!stillCurrent()) return;
  // No shell, no extra turn of the event loop before the lock is taken.
  if (hasDesktopShell()) {
    const { projectWriteAccess } = await import("../lib/desktopLockBridge");
    if (!stillCurrent()) return;
    const { writable, holder } = await projectWriteAccess(path);
    if (!stillCurrent()) return;
    if (!writable) {
      const held = useProjectLock.getState();
      if (held.path === path && held.status === "held-by-me") {
        useProjectLock.setState({ needsSaveDialog: true }); // ours already: keep it, ask at Ctrl+S
        return;
      }
      // Opened, not saved here: nothing to lock. Name another window only when its lock is live.
      // A stale one is left out: the Save dialog's own acquire takes it over.
      const mine = useProjectLock.getState().instanceId;
      const live = holder !== null && classifyLock({ ...holder, pid: String(holder.pid) }, mine, Date.now()) === "held-by-other-live";
      useProjectLock.setState({ ...DETACHED_LOCK, path, status: live ? "held-by-other-live" : "unlocked", needsSaveDialog: true });
      if (live && !quiet) toast(`"${name}": ${readOnlyOpenReason("held-by-other-live")}`, "info");
      return;
    }
  }
  const result = await useProjectLock.getState().openProject(path);
  // Another window holds it: Ctrl+S says it is read-only rather than opening a Save dialog.
  const held = useProjectLock.getState();
  if (result.readOnly && held.path === path && held.record !== null) useProjectLock.setState({ needsSaveDialog: false });
  const { refused } = result;
  const why = refused ? unverifiedLockReason(path, refused.cannotCreate === true) : readOnlyOpenReason(result.status);
  if (result.readOnly && !quiet) toast(`"${name}": ${why}`, "info", ...(refused ? [{ ttlMs: 10_000 }] : []));
}
