// The Curve Fit model picker's recents: the (try/catch-guarded) localStorage
// list of recently fitted models. (Search is lib/fitModelSearch.)
//
// The fit itself records (recordRecentModel), never a selection, so browsing
// the list cannot reorder it. Custom equations are not recorded.

const KEY = "qz.fitModels.recent";
export const RECENT_MAX = 3;
export const RECENT_GROUP = "Recent";

/** This session's list when storage is unavailable (private window, blocked). */
let memory: string[] | null = null;
const listeners = new Set<() => void>();

/** The recently fitted registry models, newest first. */
export function readRecents(): string[] {
  try {
    if (memory) return memory; // storage refused a write this session
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return memory ?? [];
  }
}

/** The new recents list with `value` first (custom equations are not recorded). Pure. */
export function pushRecent(value: string, current: readonly string[]): string[] {
  if (value === "" || value.startsWith("custom:")) return [...current];
  return [value, ...current.filter((v) => v !== value)].slice(0, RECENT_MAX);
}

/** Record that a fit was run with `value` and tell any mounted picker. */
export function recordRecentModel(value: string): void {
  const current = readRecents();
  const next = pushRecent(value, current);
  if (next.join("\u0000") === current.join("\u0000")) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    memory = next; // blocked storage: the list lives for this session only
  }
  listeners.forEach((l) => l());
}

/** Subscribe to recordRecentModel (for useSyncExternalStore). */
export function subscribeRecents(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
