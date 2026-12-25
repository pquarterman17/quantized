// What a paste would add, before anything is added (plan 6.4): first rows,
// columns, header guess, delimiter and decimal separator. Import / Cancel;
// "With options…" hands the text to the import sheet instead.

import { useEffect, useId, useRef } from "react";

import { useEscapeSurface } from "../../../lib/escapeStack";
import type { PasteAsk } from "../../../store/importSurfaces";
import { Button } from "../../primitives";
import { DialogFooter } from "../../primitives/DialogFooter";
import { DialogSurface } from "../DialogSurface";
import { useDialogFocus } from "../useDialogFocus";

export default function PastePreviewDialog({ ask }: { ask: PasteAsk }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  // Focus starts on Import, so Enter imports what is on screen (a paste is one undo step).
  // Declared before useDialogFocus, which leaves focus alone once it is inside.
  useEffect(() => ref.current?.querySelector<HTMLElement>(".qz-dialog-footer button:last-child")?.focus(), []);
  useDialogFocus(ref, true);
  useEscapeSurface("modal", () => (ask.answer("cancel"), true), true);
  return (
    <DialogSurface>
      <div className="qz-overlay-backdrop" onMouseDown={() => ask.answer("cancel")}>
        <div
          ref={ref}
          role="dialog"
          aria-labelledby={titleId}
          className="qzk-glass qz-dialog qz-paste-preview"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <h2 id={titleId}>Paste data</h2>
          <div className="qz-paste-body">
            <p>
              {ask.rowCount.toLocaleString("en-US")} {ask.rowCount === 1 ? "row" : "rows"}, {ask.columns.length}{" "}
              {ask.columns.length === 1 ? "column" : "columns"}
            </p>
            <dl className="qz-paste-facts">
              <dt>Delimiter</dt>
              <dd>{ask.delimiter}</dd>
              <dt>Decimal separator</dt>
              <dd>{ask.decimal}</dd>
              <dt>Header</dt>
              <dd>{ask.header}</dd>
            </dl>
            <div className="qz-paste-table" tabIndex={0} role="region" aria-label="First rows">
              <table>
                <thead>
                  <tr>
                    {ask.columns.map((c, i) => (
                      <th key={i} scope="col">
                        {c.name}
                        {c.unit ? ` (${c.unit})` : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ask.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((v, c) => (
                        <td key={c}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {ask.rowCount > ask.rows.length && <p>First {ask.rows.length} rows shown.</p>}
            {ask.notes.map((n, i) => (
              <p key={i}>{n}</p>
            ))}
          </div>
          <DialogFooter
            tertiary={
              <Button type="button" variant="ghost" onClick={() => ask.answer("options")}>
                With options…
              </Button>
            }
            onCancel={() => ask.answer("cancel")}
            confirmLabel="Import"
            onConfirm={() => ask.answer("import")}
          />
        </div>
      </div>
    </DialogSurface>
  );
}
