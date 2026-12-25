// One command-palette option: label and one-line description on the left, its
// shortcut and menu path on the right (so the palette teaches the menus).

import type { ReactNode } from "react";

import { BROWSER_RESERVED } from "../Shell/appMenuPlacement";
import { hasDesktopShell } from "../../lib/desktopBridge";
import { formatShortcut, isMacPlatform } from "../../lib/shortcutFormat";
import type { Action } from "../../store/commands";

// Resolved once at module load — the host platform does not change.
const IS_MAC = isMacPlatform();

export default function PaletteOption({ id, a, hits, path, reason, active, onHover, onPick }: {
  id: string;
  a: Action;
  hits: number[];
  path?: string;
  /** Why the command cannot run now; the row is inert when set. */
  reason?: string;
  active: boolean;
  onHover: () => void;
  onPick: (keepOpen: boolean) => void;
}) {
  // An unavailable row says WHY and still WHAT it does (UX menus audit N15).
  const description = [reason, a.description].filter(Boolean).join(" · ");
  const off = reason !== undefined;
  return (
    <div
      id={id}
      role="option"
      // The name is the label alone; outcome, shortcut and menu path are the description.
      aria-label={a.label}
      aria-describedby={`${id}-d ${id}-m`}
      aria-selected={active}
      aria-disabled={off || undefined}
      className={`qz-cmdk-item${active ? " active" : ""}${off ? " disabled" : ""}`}
      // Move, not enter: a list changing under a resting pointer must not steal the selection.
      onMouseMove={onHover}
      onMouseDown={(e) => {
        // Keep focus in the input (a blur would strand Escape/Enter).
        e.preventDefault();
        if (!off) onPick(e.ctrlKey || e.metaKey);
      }}
    >
      <span className="qz-cmdk-copy">
        <span className="qz-cmdk-label">{highlight(a.label, hits)}</span>
        {description && <span id={`${id}-d`} className="qz-cmdk-desc" title={description}>{description}</span>}
      </span>
      <span id={`${id}-m`} className="qz-cmdk-meta">
        {a.shortcut && (
          <span className="qz-shortcut">
            {formatShortcut(a.shortcut, IS_MAC)}
            {BROWSER_RESERVED.has(a.id) && !hasDesktopShell() ? " (desktop app)" : ""}
          </span>
        )}
        {path && <span className="qz-cmdk-cat">{path}</span>}
      </span>
    </div>
  );
}

function highlight(label: string, hits: number[]): ReactNode {
  if (hits.length === 0) return label;
  const set = new Set(hits);
  return label.split("").map((ch, i) =>
    set.has(i) ? (
      <mark key={i} className="qz-cmdk-hit">
        {ch}
      </mark>
    ) : (
      ch
    ),
  );
}
