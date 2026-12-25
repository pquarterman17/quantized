// Which tool windows a restored layout had open. A tool's open flag is session
// state, so a restore (workspaceHydrationRun) queues the ids here and the
// layout host (ToolWindowsSync) opens them again, leaving the saved order and
// front tab as they were.

let pending: string[] = [];
const restoring = new Set<string>();

export function queueToolRestore(placements: Partial<Record<string, { open: boolean }>>): void {
  pending = Object.entries(placements)
    .filter(([ref, p]) => ref.startsWith("tool:") && p?.open)
    .map(([ref]) => ref.slice(5));
}

export function takeToolRestore(): string[] {
  const ids = pending;
  pending = [];
  for (const id of ids) restoring.add(id);
  return ids;
}

/** A restore is still bringing this tool back: its placement stays open until it mounts. */
export function isRestoringTool(id: string): boolean {
  return restoring.has(id) || pending.includes(id);
}

/** True once, for the mount a restore caused. */
export function consumeRestoring(id: string): boolean {
  return restoring.delete(id);
}
