// Another window's lock record, as last seen, is not repeated as a refusal
// without being read again: that window may have closed since. If it has, this
// window takes the lock the way an open does (atomically, so two windows never
// both hold it), and Ctrl+S then saves in place; a file that changed meanwhile
// is left to the access check, which says so and asks where to save.

import { classifyLock } from "../lib/lockState";
import type { ProjectIdentity } from "./project";
import { bindProjectLock } from "./projectLockBind";
import { useProjectLock } from "./projectLock";
import { useApp } from "./useApp";

export async function recheckForeignHolder(project: ProjectIdentity, stillCurrent: () => boolean): Promise<void> {
  const held = useProjectLock.getState();
  if (held.path !== project.path) return;
  if (held.record !== null && held.record.instanceId === held.instanceId) return;
  // With no record: only a window that was refused or lost the lock, not one whose open is still running.
  if (held.record === null && !(held.needsSaveDialog && held.status === "held-by-other-live")) return;
  const record = await held.provider.read(project.path).catch(() => held.record);
  if (useProjectLock.getState().record !== held.record || !stillCurrent()) return; // something newer was learned meanwhile
  if (record !== null) {
    useProjectLock.setState({ status: classifyLock(record, held.instanceId, Date.now()), record });
    return;
  }
  // Nobody holds it: the read-only line is no longer true.
  const { status, setStatus } = useApp.getState();
  if (status.includes("another instance")) setStatus("");
  await bindProjectLock(project, stillCurrent, true);
}
