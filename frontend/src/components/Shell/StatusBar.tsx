// Status bar. Left: connection dot, the last message, the last edit with its Undo, running work with Cancel. Then the
// cursor's x and y. Right, never pushed off: autosave health, selection statistics, the dataset, the counts and the
// notifications list. (What to do with excluded rows is a View setting: its command is `toggle-excluded-rows`.)

import { useEffect } from "react";
import { plural } from "../../lib/plural";

import { StatusDot } from "../primitives";
import { useConnection } from "../../lib/lifecycle";
import { lazyRegion } from "../../lib/lazyRegion";
import { isAutosaveSizeError } from "../../lib/autosaveSizeFlag";
import { useAutosaveStatus } from "../../store/autosaveStatus";
import { useVisiblePendingOps } from "../../store/useVisiblePendingOps";
import { useApp } from "../../store/useApp";
import { useSelectionStats } from "../../store/selectionStats";
import { useShownDataset } from "../../store/useShownDataset";
import { retryAutosaveRestoreNow } from "../../autosaveStartupRestore";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { CHECKING_DRIVE, statusTitle } from "../../lib/statusLine";
import { useOfflineLabel } from "./useOfflineLabel";
import Icon from "../primitives/Icon";
import { CLOSE, WARNING } from "../../lib/glyphPaths";

/** Clock time of the last successful autosave, or "" when there isn't one. */
function savedAtLabel(savedAt: number | null): string {
  if (savedAt == null) return "";
  // 24-hour HH:MM: "autosaved 05:06" reads without an AM/PM suffix to misparse.
  return new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** A command's status line fades after this long (UX10 P1-13: "2 non-positive
 *  points hidden" stayed up after the plot changed). Errors stay until replaced. */
const STATUS_TTL_MS = 15_000;

export const StatusPart = lazyRegion(() => import("./StatusParts"), "Status bar control");

export default function StatusBar() {
  const status = useApp((s) => s.status);
  const statusDanger = useApp((s) => s.statusDanger);
  const statusWarn = useApp((s) => s.statusWarn);
  const setStatus = useApp((s) => s.setStatus);
  const connected = useConnection((s) => s.connected);
  const stale = useConnection((s) => s.stale);
  const offline = useOfflineLabel(connected);
  const count = useApp((s) => s.datasets.length);
  const graphs = useApp((s) => (s.datasets.length ? s.plotWindows.filter((w) => w.kind === "plot").length : 0));
  const active = useShownDataset(); // the dataset the Stage shows (worksheet tab: worksheetId)
  const health = useAutosaveStatus((s) => s.health);
  // "saved" only when a project file holds every change; otherwise the autosave is all there is.
  const saved = useApp((s) => !s.projectDirty && !!(s.currentProject || s.browserFileName));
  const visibleOps = useVisiblePendingOps();
  const selStats = useSelectionStats((s) => s.text);
  useEffect(() => {
    // A wait on a drive can outlast the fade by half a minute: its note stays.
    if (!status || status === CHECKING_DRIVE || (statusDanger !== null && statusDanger === status)) return;
    // The cleanup cancels this timer whenever a newer status replaces it, so
    // firing means nothing newer arrived.
    const t = setTimeout(setStatus, STATUS_TTL_MS, "");
    return () => clearTimeout(t);
  }, [status, statusDanger, setStatus]);

  return (
    <footer className="qzk-statusbar">
      <span className="qzk-conn">
        <StatusDot tone={!connected ? "warn" : statusDanger !== null && statusDanger === status ? "danger" : statusWarn !== null && statusWarn === status ? "warn" : "ok"} />
        {stale && <span className="qzk-conn-stale">{stale}</span>}
        {offline && !stale && <span className="qzk-conn-stale" role="status" title="The browser lost its connection to the qz server: edits stay in this window, but exports and server-side analysis fail until it answers again">{offline}</span>}
        {/* The result of most commands lands here: a polite live region,
            mounted while empty, and exempt from a dialog's background inert
            (R12) like the two regions below. */}
        <span role="status" aria-live="polite" aria-label="Status message" data-live-region="" title={status ? statusTitle(status) : undefined}>
          {status}
        </span>
      </span>
      <StatusPart part="last" />
      {/* P3.4 slice 2: the in-flight signal the 2026-07-26 audit's #2 gap
          named ("every command-palette export runs untracked") — an async
          command now shows here for as long as it runs, past the age-gate,
          instead of firing silently until its completion/failure toast. */}
      {/* The live region is rendered UNCONDITIONALLY and only its CONTENT is
          toggled. Review round: the first cut rendered the whole span only
          when an operation existed, so the region entered the DOM in the same
          commit as its first text — and screen readers commonly do not
          announce a live region created together with its content, losing the
          first (often the only) announcement. An empty region that is already
          present when text arrives is what actually gets announced.

          Progress, not a failure — `polite` so it never interrupts, unlike the
          `role="alert"` autosave-failure banner below. `aria-atomic`
          re-announces the whole label on each change (e.g. "Importing 3/19: …"
          ticking) rather than a diff a reader would garble.

          `aria-label` gives it a NAME, so it is distinguishable from the other
          `role="status"` elements in the app (Stage/ToolHud, the WhatIsThis
          badge). That helps a screen-reader user, who otherwise hears an
          announcement with no idea which region produced it — and it is why a
          bare `getByRole("status")` is no longer a safe locator, which is how
          this landed CI-red once (see region-tool-escape.spec.ts). */}
      {/* R12: `data-live-region` exempts THIS span — not the whole status bar —
          from the `inert` an open dialog puts on the background
          (lib/modalInert.ts descends into the footer, so the rest of it still
          goes inert). The per-op Cancel controls inside it stay reachable with
          it, deliberately: they cancel the background work it reports. */}
      <span
        className={visibleOps.length > 0 ? "qzk-pending" : undefined}
        title={visibleOps.length > 0 ? visibleOps.map((o) => o.label).join(", ") : undefined}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        aria-label="Background operations"
        data-live-region=""
      >
        {visibleOps.length > 0 && (
          <>
            <StatusDot tone="accent" />
            {visibleOps[0].label}
            {visibleOps.length > 1 && ` (+${visibleOps.length - 1} more)`}
          {/* P3.4 slice 1: only the op(s) that opted in carry a `cancel` —
              everything else renders exactly as slice 2 left it. F6 (2026-
              09-13 adversarial review): ONE Cancel control per visible op
              that carries one, not only the oldest — an export (or a
              second import batch) started while another op is already
              running used to have NO way to cancel it from the UI at all,
              since only visibleOps[0] ever rendered a control. The label/
              "+N more" text above still collapses to the oldest op only
              (compact layout unchanged); only the controls fan out.

              F5 (2026-09-13 round-2 adversarial review): that fan-out then
              multiplied a PRE-EXISTING a11y gap (PRIMARY_SOFTWARE_AUDIT_PLAN
              P3.3's own Group I finding) instead of fixing it — every button
              rendered the identical `aria-label="Cancel"`/`title="Cancel"`,
              so two concurrent ops gave a screen-reader user "Cancel button,
              Cancel button" with no way to tell them apart, and a sighted
              user two identical ✕ glyphs. Each op's own label (already in
              hand, already unique enough to distinguish "Importing a.dat…"
              from "Importing b.dat…") makes both the name and the title
              distinct per control. */}
          {visibleOps
            .filter((o) => o.cancel)
            .map((o) => (
              <button
                key={o.id}
                type="button"
                className="qzk-pending-cancel"
                title={`Cancel ${o.label}`}
                aria-label={`Cancel ${o.label}`}
                onClick={o.cancel}
              >
                <Icon d={CLOSE} />
              </button>
            ))}
          </>
        )}
      </span>
      <span className="qzk-spacer" style={{ flex: 1 }} />
      <StatusPart part="cursor" />
      {/* MAIN #32: autosave health. A FAILING save stays visible until the next
          success — the pre-#32 warning was a status line that scrolled away,
          which is how a user ends up trusting an autosave that stopped working.
          A healthy save shows only a quiet timestamp. This precedence is
          unaffected by the pending-ops indicator above — it renders
          unconditionally and never displaces this block. */}
      {health.error ? (
        // R12: an autosave failure raised while a dialog is open must still
        // be announced, so this alert is exempt from the background `inert`.
        <span
          role="alert"
          data-live-region=""
          style={{ color: "var(--danger, #d33)" }}
          title={isAutosaveSizeError(health.error) ? `Autosave is failing: ${health.error}` : `Autosave is failing: ${health.error}. Use File ▸ Save to save manually.`}
        >
          {isAutosaveSizeError(health.error) ? <span><Icon d={WARNING} /> autosave failing — project too large</span> : <span><Icon d={WARNING} /> autosave failing</span>}
        </span>
      ) : health.paused ? (
        // Paused on purpose (another tab holds the slot / opened as a copy):
        // not a failure, so no alert role and no danger colour.
        <span style={{ color: "var(--text-dim)" }} title={health.paused}>
          {health.paused.startsWith("autosave is off") ? "autosave off — opened as copy" : "autosave paused — open in another tab"}
        </span>
      ) : health.restoreError ? (
        // Review R8: a restore still pending is not an autosave failure —
        // saves may be succeeding. Its own label; a click retries a restore
        // that is still failing at once, or re-offers the Append / Replace /
        // Discard prompt once there is one to answer (review F10).
        <button
          type="button"
          className="qzk-conn-stale"
          style={{ background: "none", border: "none", padding: 0, font: "inherit", cursor: "default" }}
          title={health.restoreError}
          onClick={() => retryAutosaveRestoreNow() || void runLazy("Loading restore prompt…", () => import("../../lib/lateRestore")).then((m) => m.reofferLateRestore(), onLoadFailure)}
        >
          {health.restoreKept ? <span><Icon d={WARNING} /> unsaved work kept — Replace or Discard</span> : <span><Icon d={WARNING} /> unsaved work not restored</span>}
        </button>
      ) : saved ? (
        <span style={{ color: "var(--text-faint)" }}>saved</span>
      ) : (
        health.savedAt != null && (
          <span
            style={{ color: "var(--text-faint)" }}
            title={`Last autosave ${new Date(health.savedAt).toLocaleString()} · ${health.count} recovery point${plural(health.count)}`}
          >
            autosaved {savedAtLabel(health.savedAt)}
          </span>
        )
      )}
      {selStats && (
        <span style={{ color: "var(--text-dim)" }} title="Statistics of the selected worksheet cells (excluded rows skipped)" aria-label="Selection statistics">
          {selStats}
        </span>
      )}
      {active && (
        // A long name truncates (UX-017); its counts and the message keep their room.
        <span className="qzk-status-dataset" style={{ color: "var(--text-dim)" }} title={active.name}>
          <span>{active.name}</span>
          <span>{` · ${active.data.time.length} pts · ${active.data.labels.length} ch`}</span>
        </span>
      )}
      <span className="qzk-status-count">
        {count} dataset{plural(count)}
        {graphs > 0 && ` · ${graphs} graph${plural(graphs)}`}
      </span>
      <StatusPart part="notes" />
    </footer>
  );
}
