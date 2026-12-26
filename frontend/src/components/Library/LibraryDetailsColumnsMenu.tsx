// PR L (L0.56) — the Details view's "selectable metadata columns" picker: a
// plain disclosure button + checkbox list. Split out of LibraryDetails.tsx
// purely for the component-ceiling ratchet (architecture.test.ts) — this
// file owns no state of its own, LibraryDetails.tsx still owns
// `visibleColumns`/`columnsMenuOpen` (session-local, not yet .dwk-persisted;
// see that file's header).

import { useEffect, useRef } from "react";
import { listen, ownerWin } from "../../lib/ownDocument";
import { LIBRARY_DETAILS_COLUMNS, type LibraryDetailsColumnKey } from "../../lib/libraryDetailsColumns";
import Icon from "../../lib/Icon";
import { CHEVRON_DOWN } from "../../lib/glyphPaths";

interface Props {
  open: boolean;
  visibleColumns: ReadonlySet<LibraryDetailsColumnKey>;
  onToggleOpen: () => void;
  onToggleColumn: (key: LibraryDetailsColumnKey) => void;
}

export default function LibraryDetailsColumnsMenu({ open, visibleColumns, onToggleOpen, onToggleColumn }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Outside press closes it (focus follows the press).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent): void => {
      if (!root.current?.contains(e.target as Node)) onToggleOpen();
    };
    return listen(ownerWin(root.current), "pointerdown", onDown, true);
  }, [open, onToggleOpen]);
  return (
    <div
      ref={root}
      className="qzk-details-colpicker"
      onKeyDown={(e) => {
        if (!open || e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onToggleOpen();
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        className="qzk-details-manual"
        aria-label="Choose columns"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={onToggleOpen}
      >
        <span>Columns <Icon d={CHEVRON_DOWN} /></span>
      </button>
      {open && (
        <div className="qzk-details-colmenu" role="menu" aria-label="Choose Details columns">
          {LIBRARY_DETAILS_COLUMNS.map((col) => (
            <label key={col.key} className="qzk-details-colitem">
              <input type="checkbox" checked={visibleColumns.has(col.key)} onChange={() => onToggleColumn(col.key)} />
              {col.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
