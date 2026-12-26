// The export view's action row (UX-H review item 5), under the preview: the
// shared dialog footer, always [Cancel] [Apply to plot] [Export PDF…]. The preview column is sticky (top) and this row sticks to
// the bottom of the window's scroller, so it stays in reach however long the
// settings column runs and however short the window is resized.

import { useEffect, useState } from "react";

import { Button } from "../../primitives";
import { DialogFooter } from "../../primitives/DialogFooter";

const note = { color: "var(--text-dim)", fontSize: "var(--font-size-sm)", fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums" } as const;

export default function ExportFooter({
  fmt, onExport, exportDisabledReason, canonical, detached, dirty, canApply, applyBlockedReason, onApply, onClose, revision = null,
}: {
  fmt: string;
  onExport: () => void;
  /** Non-null disables Export and explains why (as the button's tooltip). */
  exportDisabledReason: string | null;
  canonical: boolean;
  /** A detached draft: applying creates a new editable figure. */
  detached: boolean;
  dirty: boolean;
  canApply: boolean;
  applyBlockedReason: string | null;
  /** Apply keeps this window open (apply, then export); a true result shows the brief "Applied" note. */
  onApply: () => boolean | void;
  onClose: () => void;
  /** The figure revision Export writes (lib/figureRevision); null for a legacy preview. */
  revision?: string | null;
}) {
  // "Applied": until the next edit makes the draft differ from the plot again.
  const [applied, setApplied] = useState(false);
  useEffect(() => { if (dirty) setApplied(false); }, [dirty]);
  return (
    <div
      style={{
        display: "flex", flexDirection: "column", gap: 6, paddingTop: 8, borderTop: "1px solid var(--border-soft)",
        // The scroller (.qzk-win-body) has `--pad-lg` bottom padding: stick
        // past it and add it back inside, so the row sits flush and opaque.
        position: "sticky", bottom: "calc(var(--pad-lg) * -1)", paddingBottom: "var(--pad-lg)", background: "var(--surface-2)",
      }}
    >
      {canonical && applyBlockedReason && (
        <div role="alert" className="qzk-msg" style={{ color: "var(--danger)", fontSize: "var(--font-size-sm)" }}>
          {applyBlockedReason}
        </div>
      )}
      <div role="group" aria-label="Export actions">
        <DialogFooter
          tertiary={<>
            {canonical && revision && (
              <span title="Export writes exactly this revision of the figure; it changes when the figure does." style={note}>
                Revision {revision}
              </span>
            )}
            <span role="status" style={note}>{canonical && applied && !dirty && !detached ? "Applied to plot" : ""}</span>
          </>}
          onCancel={onClose}
          secondary={canonical && (
            <Button onClick={() => setApplied(onApply() !== false)} disabled={!canApply} title={applyBlockedReason ?? undefined}>
              {detached ? "Create Editable Figure" : "Apply to plot"}
            </Button>
          )}
          confirmLabel={`Export ${fmt.toUpperCase()}…`}
          onConfirm={onExport}
          disabledReason={exportDisabledReason}
        />
      </div>
    </div>
  );
}
