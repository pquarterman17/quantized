// The empty-Library home screen (MAIN_PLAN #38): recent files, working paths and
// autosave health. The start page in the centre (Stage/EmptyProjectStage) owns
// Open, Import, Sample data and recent projects, so none of those repeat here.
//
// COMPOSES, never duplicates: recents and working paths come from the #31
// stores, recovery health from the #32 one. Nothing here owns state.
//
// Non-destructive by construction. A missing or offline source is SHOWN and
// nothing more: a share that is merely unmounted must never be treated as a
// deleted file.

import { useEffect, useState, useRef } from "react";
import { flushSync } from "react-dom";
import { plural } from "../../lib/plural";

import { pathState, type PathState } from "../../lib/desktopBridge";
import { recentKey, type RecentFile } from "../../lib/recentFiles";
import { recentParentLabel, relativeTime } from "../../lib/recentLabels";
import { reopenRecent } from "../../lib/reopenRecent";
import { useAutosaveStatus } from "../../store/autosaveStatus";
import { absorbStrayDeleteOnContainer, removeRowSafely } from "../../lib/focusGuard";
import { useApp } from "../../store/useApp";
import { useWorkingPaths } from "../../store/workingPaths";
import { IconButton } from "../primitives/IconButton";
import Icon from "../primitives/Icon";
import { MINUS, STAR, WARNING } from "../../lib/glyphPaths";

/** Short badge for a source's reachability. `ok`/`unknown` render nothing —
 *  a badge on every healthy row is noise, and "unknown" (no desktop bridge to
 *  ask) must not look like a problem. */
export function stateBadge(state: PathState): { text: string; tone: string } | null {
  if (state === "offline") return { text: "offline", tone: "var(--warn, #c80)" };
  if (state === "missing") return { text: "missing", tone: "var(--danger, #d33)" };
  if (state === "invalid") return { text: "bad path", tone: "var(--danger, #d33)" };
  if (state === "permission_denied") return { text: "no access", tone: "var(--warn, #c80)" };
  return null;
}

/** Probe each recent entry that HAS a path. Entries without one are skipped:
 *  a browser upload never had a path, so there is nothing to check and
 *  claiming otherwise would be a false signal. */
function useRecentStates(recent: RecentFile[]): Record<string, PathState> {
  const [states, setStates] = useState<Record<string, PathState>>({});
  // Re-probe when the set of paths changes, not on every render.
  const key = JSON.stringify(recent.flatMap((r) => (r.path ? [r.path] : [])));
  useEffect(() => {
    let cancelled = false;
    void Promise.all(
      (JSON.parse(key) as string[]).map(async (path) => [recentKey({ name: "", path }), await pathState(path)] as const),
    ).then((pairs) => {
      if (!cancelled) setStates(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
  }, [key]);
  return states;
}

export default function HomeScreen({ onImport }: { onImport: () => void }) {
  const recent = useApp((s) => s.recent);
  const removeRecent = useApp((s) => s.removeRecent);
  const homeRef = useRef<HTMLDivElement>(null);
  const paths = useWorkingPaths((s) => s.paths);
  const setPinned = useWorkingPaths((s) => s.setPinned);
  // Not `usePath`: a `use`-prefixed local reads as a React hook (and trips
  // rules-of-hooks when called in the onClick below) — it is a store action.
  const recordPathUse = useWorkingPaths((s) => s.use);
  const health = useAutosaveStatus((s) => s.health);
  const states = useRecentStates(recent);

  return (
    // tabIndex/keydown: hardening review fix — the recents ✕ removal needs a
    // SURVIVING focus anchor (removeRowSafely) + a stray-Delete absorber, or
    // Chromium orphans focus to <body> and the next Delete removes the
    // active dataset (lib/focusGuard.ts's incident class).
    <div ref={homeRef} tabIndex={-1} onKeyDown={absorbStrayDeleteOnContainer} style={{ padding: 10, display: "flex", flexDirection: "column", gap: 12 }}>
      {recent.length > 0 && (
        <div>
          <div className="qzk-menu-label">Recent</div>
          {recent.slice(0, 6).map((r) => {
            const badge = stateBadge(states[recentKey(r)] ?? "unknown");
            return (
              <div
                key={recentKey(r)}
                className="qz-meta-row"
                style={{ display: "flex", alignItems: "center", gap: 6 }}
              >
                <button
                  className="qzk-menu-item"
                  style={{ flex: 1, textAlign: "left" }}
                  title={r.path ?? `${r.name} — re-opens the import picker`}
                  onClick={() => void reopenRecent(useApp.getState(), r)}
                >
                  <span className="qzk-menu-trunc">
                    {r.name}{r.path ? ` — ${recentParentLabel(r.path)}` : ""}
                  </span>
                </button>
                {badge && (
                  <span className="qz-shortcut" style={{ color: badge.tone }} title={
                    badge.text === "offline"
                      ? "The drive or share is not available right now — it will work again when reconnected"
                      : "Not found at its saved location — opening will let you locate it"
                  }>
                    {badge.text}
                  </span>
                )}
                <span className="qz-shortcut">{relativeTime(r.at, Date.now())}</span>
                {/* A real button, so it is keyboard-reachable. Removing the
                    entry unmounts the button itself, so removeRowSafely
                    moves focus to homeRef first; homeRef absorbs a stray
                    Delete. Without that, focus would fall to <body> and arm
                    the global Delete shortcut (Retrospective-audit P2). The
                    button absorbs Delete/Backspace aimed at itself for the
                    same reason. */}
                <IconButton
                  label={`Remove ${r.name} from recent`}
                  description="Remove from recent"
                  onClick={() => removeRowSafely(homeRef.current, () => removeRecent(r))}
                  onKeyDown={absorbStrayDeleteOnContainer}
                >
                  <Icon d={MINUS} />
                </IconButton>
              </div>
            );
          })}
        </div>
      )}

      {paths.length > 0 && (
        <div>
          <div className="qzk-menu-label">Working paths</div>
          {paths.slice(0, 6).map((p) => (
            <div
              key={p.path}
              className="qz-meta-row"
              style={{ display: "flex", alignItems: "center", gap: 6 }}
            >
              <button
                className="qzk-menu-item"
                style={{ flex: 1, textAlign: "left" }}
                title={`${p.path} — import dialogs will open here`}
                onClick={() => {
                  recordPathUse(p.path);
                  onImport();
                }}
              >
                <span className="qzk-menu-trunc">{p.label}</span>
              </button>
              {/* Toggling re-sorts the list and can push this path out of the
                  six shown (or evict it), unmounting the focused button, so it
                  goes through removeRowSafely like the recent ✕ above. The
                  toggle is committed synchronously so that, when the row is
                  still shown (the usual case), focus goes straight back to
                  this button instead of staying on the whole home screen. */}
              <IconButton
                label={p.pinned ? `Unpin ${p.label}` : `Pin ${p.label}`}
                description={p.pinned ? "Unpin" : "Pin so it is never evicted"}
                onClick={(e) => {
                  const pin = e.currentTarget;
                  removeRowSafely(homeRef.current, () => flushSync(() => setPinned(p.path, !p.pinned)));
                  if (pin.isConnected) pin.focus();
                }}
                onKeyDown={absorbStrayDeleteOnContainer}
              >
                <Icon d={STAR} solid={p.pinned} />
              </IconButton>
            </div>
          ))}
        </div>
      )}

      <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
        {health.error ? (
          <span role="alert" style={{ color: "var(--danger, #d33)" }}>
            <span><Icon d={WARNING} /> autosave is failing — use File ▸ Save</span>
          </span>
        ) : health.savedAt != null ? (
          <>
            Autosave healthy · {health.count} recovery point
            {plural(health.count)}
          </>
        ) : (
          "Nothing autosaved yet since the app started"
        )}
      </div>
    </div>
  );
}
