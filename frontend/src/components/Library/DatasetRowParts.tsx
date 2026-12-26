// Two small pieces of a worksheet row, shared verbatim between DatasetRow's
// full card (flat/search list, Smart Folders) and its compact single-line
// Tree row (UX-001) — one file (not two) to keep the per-module bundling
// overhead down (MAIN_PLAN #29's eager-bundle budget: Library.tsx imports
// DatasetRow.tsx eagerly, so everything it imports ships eager too).
//
// `DatasetRowControls` — grip mark, "⋯" resting-cue menu button, stale
// dot, RecomputedMark, DerivedWorksheetMark, sheet chip.
//
// `DatasetRowName` — the name: a static span (double-click to rename) or the
// inline rename `<input>` when active. Both variants keep the exact same
// `.qzk-ds-name` class (LibraryTree.test.tsx queries it directly).
//
// `DatasetRowTags` — tag chips (click filters), per-tag remove, and the
// add-tag button/input. Shared by both layouts (UX-001 review round: Tree view
// had silently lost them); in the compact row it is a full-width flex child
// that wraps onto its own line, so it takes NO height unless the dataset has
// tags or one is being added.
//
// Extracted out of DatasetRow.tsx so the compact layout doesn't duplicate
// any of them (DatasetRow.tsx sits near the 400-line component ceiling).

import DerivedWorksheetMark from "./DerivedWorksheetMark";
import RecomputedMark from "./RecomputedMark";
import { isOriginBookDataset } from "../../lib/grouping";
import { innerTabIndex, type TreeItemProps } from "../../lib/libraryTreeNav";
import type { Dataset } from "../../lib/types";
import { originSheetName } from "../../lib/grouping";
import { splitNameTail } from "../../lib/nameSplit";
import { EXTENSION } from "../../lib/nameTail";
import { MiddleEllipsis } from "../primitives/MiddleEllipsis";
import { useApp } from "../../store/useApp";
import Icon from "../primitives/Icon";
import { DOT, MINUS } from "../../lib/glyphPaths";
import { MORE } from "../../lib/glyphPathsPanels";

interface ControlsProps {
  dataset: Dataset;
  stale: boolean;
  onRecalc: () => void;
  /** Sheet number (>1) for a non-first sheet of a multi-sheet Origin
   *  pseudo-book group — see DatasetRow's own prop doc. */
  sheetNumber?: number;
  /** Opens the row's context menu anchored at `el` — the caller decides
   *  whether opening also selects the row first (DatasetRow.tsx: selects
   *  when not already selected, matching the pre-extraction behavior). */
  onOpenMenu: (el: HTMLElement) => void;
  /** Set inside LibraryTree (U5): the menu button stays in the Tab sequence
   *  only on the roving row. */
  treeItem?: TreeItemProps;
}

export function DatasetRowControls({ dataset: d, stale, onRecalc, sheetNumber, onOpenMenu, treeItem }: ControlsProps) {
  return (
    <>
      {/* A mark only: the whole row is the drag handle (useRowDrag.tsx). */}
      <span className="qzk-drag-handle" aria-hidden="true">
        ⠿
      </span>
      {/* Resting cue (GUI_INTERACTION #8): opens the identical menu a
       *  right-click or the ContextMenu key does. */}
      <button
        className="qzk-menu-btn"
        tabIndex={innerTabIndex(treeItem)}
        title="More actions"
        aria-label="More actions"
        onClick={(e) => {
          e.stopPropagation();
          onOpenMenu(e.currentTarget);
        }}
      >
        <Icon d={MORE} />
      </button>
      {stale && (
        <span
          className="qzk-stale-dot"
          title="stale — data changed; click to recalculate now"
          onClick={(e) => {
            e.stopPropagation();
            onRecalc();
          }}
        >
          <Icon d={DOT} solid />
        </span>
      )}
      <RecomputedMark spec={d.fitSpec} stale={stale} />
      <DerivedWorksheetMark dataset={d} />
      {sheetNumber != null && (
        <span className="qzk-ds-sheet-chip" title={`${originSheetName(d) || `Sheet ${sheetNumber}`}: a sheet of the same Origin workbook`}>
          └ {originSheetName(d) || `sheet ${sheetNumber}`}
        </span>
      )}
    </>
  );
}

interface NameProps {
  dataset: Dataset;
  /** Tree-only: hide the redundant project prefix from an untouched
   *  importer-generated Origin worksheet name. */
  compactOriginName?: boolean;
  /** Tree-only: the tooltip says how to OPEN the row too (a single click
   *  there only selects -- L0.25 -- so the gesture must be discoverable). */
  openHint?: boolean;
  /** null = not editing; "" is a valid in-progress empty draft. */
  rename: string | null;
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  onStart: () => void;
}

export function DatasetRowName({ dataset: d, compactOriginName = false, openHint = false, rename, onChange, onCommit, onCancel, onStart }: NameProps) {
  if (rename != null) {
    return (
      <input
        className="qz-input qzk-ds-name"
        aria-label={`Rename "${d.name}"`}
        autoFocus
        value={rename}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => {
          if (e.key === "Enter") onCommit();
          if (e.key === "Escape") onCancel();
        }}
      />
    );
  }
  const meta = d.data.metadata as Record<string, unknown> | undefined;
  const short = typeof meta?.origin_book === "string" ? meta.origin_book : "";
  const long = typeof meta?.origin_book_long === "string" ? meta.origin_book_long : "";
  const importedLabel = long && long !== short ? `${short} — ${long}` : short;
  const sourceBase = d.source?.path.split(/[\\/]/).pop() ?? "";
  const sourceStem = sourceBase.replace(EXTENSION, "");
  const generatedName = sourceStem && importedLabel ? `${sourceStem}:${importedLabel}` : "";
  const displayName = compactOriginName && generatedName && d.name === generatedName
    ? importedLabel
    : d.name;
  // The visible label may be shortened (Tree-only), but the ACCESSIBLE name
  // must not be: a plain <span>'s name-from-content would otherwise expose
  // the shortened text to screen readers, silently dropping the file-stem
  // context that sighted users still get from the tooltip. `aria-label`
  // outranks name-from-content and `title` in accname computation, so only
  // set it (to the full stored name) when the visible text is actually
  // shortened — the common case needs no override.
  const nameAriaLabel = displayName !== d.name || splitNameTail(displayName).tail ? d.name : undefined;
  return (
    <>
      {!compactOriginName && <OriginSheetChip dataset={d} />}
      <span
        className="qzk-ds-name"
        title={openHint ? `${d.name} — F2 renames` : `${d.name} — double-click to rename`}
        aria-label={nameAriaLabel}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onStart();
        }}
      >
        <MiddleEllipsis text={displayName} />
      </span>
    </>
  );
}

/** The visible "Sheet" kind chip of an Origin worksheet row. The Tree's
 *  one-line row carries it in its counts (DatasetRow), not beside the name:
 *  there it wraps with the counts instead of cutting the sheet's name to a
 *  few letters in a narrow Library (Origin-replacement live check). */
export function OriginSheetChip({ dataset: d }: { dataset: Dataset }) {
  return isOriginBookDataset(d) ? (
    <span className="qzk-origin-kind" title="Origin worksheet">
      Sheet
    </span>
  ) : null;
}

interface TagsProps {
  dataset: Dataset;
  /** The Tree's one-line row (`qzk-ds-tags-compact`). */
  compact: boolean;
  /** The add-tag draft (null = not adding) — owned by DatasetRow because its
   *  context menu's "Add tag…" opens the input too. */
  draft: string | null;
  onDraft: (value: string | null) => void;
  onFilterTag: (tag: string) => void;
  /** -1 inside LibraryTree on a non-roving row (U5). */
  tabIndex?: number;
}

export function DatasetRowTags({ dataset: d, compact, draft, onDraft, onFilterTag, tabIndex }: TagsProps) {
  const addDatasetTag = useApp((s) => s.addDatasetTag);
  const removeDatasetTag = useApp((s) => s.removeDatasetTag);
  const commit = () => {
    if (draft && draft.trim()) addDatasetTag(d.id, draft);
    onDraft(null);
  };
  // UX8-I: an untagged compact row paints its "+" only on hover/focus, as an
  // overlay -- it no longer costs a whole line per dataset.
  const restingAdd = compact && (d.tags ?? []).length === 0 && draft == null;
  return (
    <div className={`qzk-ds-tags${compact ? " qzk-ds-tags-compact" : ""}${restingAdd ? " qzk-ds-tags-resting" : ""}`}>
      {(d.tags ?? []).map((t) => (
        <span
          key={t}
          className="qzk-tag"
          title={`Filter by "${t}"`}
          onClick={(e) => {
            e.stopPropagation();
            onFilterTag(t);
          }}
        >
          {t}
          <button
            className="qzk-tag-x"
            title="Remove tag"
            aria-label={`Remove tag ${t}`}
            tabIndex={tabIndex}
            onClick={(e) => {
              e.stopPropagation();
              removeDatasetTag(d.id, t);
            }}
          >
            <Icon d={MINUS} />
          </button>
        </span>
      ))}
      {draft != null ? (
        <input
          className="qz-input qzk-tag-input"
          autoFocus
          placeholder="tag…"
          aria-label="New tag"
          value={draft}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") onDraft(null);
          }}
        />
      ) : (
        <button
          className="qzk-tag qzk-tag-add"
          title="Add tag"
          aria-label="Add tag"
          tabIndex={tabIndex}
          onClick={(e) => {
            e.stopPropagation();
            onDraft("");
          }}
        >
          ＋ tag
        </button>
      )}
    </div>
  );
}
