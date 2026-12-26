// The conditions of one filter list as chips: each can be switched off without being deleted, edited, removed and, in the bar,
// moved between "view only" and "plots, fits and statistics". Used by the worksheet's filter bar and the Data filter window, so
// both show and edit the same entries. Between two groups the word "or" stands; inside a group the conditions are joined by "and".

import { Fragment } from "react";

import { chipText } from "../../../lib/filterDraft";
import { entryIssue } from "../../../lib/filterEngine";
import { groupOf } from "../../../lib/filterEdit";
import type { ColumnFilter, Dataset } from "../../../lib/types";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../primitives/Icon";
import { MINUS } from "../../../lib/glyphPaths";

export interface FilterChipsProps {
  ds: Dataset;
  entries: readonly ColumnFilter[];
  /** What names the list to a screen reader and in a tooltip. */
  listName: string;
  onToggle: (i: number) => void;
  /** Absent where a chip cannot be edited (the Data filter window shows the text only). */
  onEdit?: (i: number) => void;
  onRemove: (i: number) => void;
  /** Present in the bar: what the chip is now ("view only" / "plots and fits"), the sentence of what a click does, and the move. */
  mode?: { now: string; click: string };
  onMove?: (i: number) => void;
  editing?: number | null;
}

const WORD: React.CSSProperties = { color: "var(--text-faint)", fontSize: "var(--font-size-sm)" };

export default function FilterChips({ ds, entries, listName, onToggle, onEdit, onRemove, mode, onMove, editing }: FilterChipsProps) {
  return (
    <>
      {entries.map((f, i) => {
        const text = chipText(ds, f);
        const issue = f.off ? null : entryIssue(ds, f);
        const prev = entries[i - 1];
        return (
          <Fragment key={`${i}:${text}`}>
            {prev && <span style={WORD}>{groupOf(prev) === groupOf(f) ? "and" : "or"}</span>}
            <span
              className={`qz-chip${editing === i ? " qz-active" : ""}`}
              data-filter-chip={listName}
              data-off={f.off ? "true" : undefined}
              style={{ opacity: f.off ? 0.55 : 1, borderColor: issue ? "var(--danger)" : undefined }}
              title={issue ? `Not used: ${issue}.` : undefined}
            >
              <input
                type="checkbox"
                checked={!f.off}
                aria-label={`use the condition ${text}`}
                title={f.off ? "Switched off: kept but not used; click to switch it on." : "Switch this condition off without deleting it."}
                onChange={() => onToggle(i)}
              />
              {onEdit ? (
                <button
                  type="button"
                  className="qzk-chip-reset"
                  style={{ width: "auto", padding: "0 2px", color: "inherit", textDecoration: f.off ? "line-through" : undefined, fontFamily: "inherit" }}
                  aria-label={`edit the condition ${text}`}
                  title="Edit this condition."
                  onClick={() => onEdit(i)}
                >
                  {text}
                </button>
              ) : (
                <span style={{ textDecoration: f.off ? "line-through" : undefined }}>{text}</span>
              )}
              {issue && <span role="status" style={{ color: "var(--danger)" }}>not used: {issue}</span>}
              {onMove && mode && (
                <Button type="button" style={{ padding: "0 6px" }} aria-label={`${mode.click}: ${text}`} title={`${mode.click}.`} onClick={() => onMove(i)}>
                  {mode.now}
                </Button>
              )}
              <button type="button" className="qzk-chip-reset" aria-label={`remove the condition ${text}`} title="Delete this condition." onClick={() => onRemove(i)}>
                <Icon d={MINUS} />
              </button>
            </span>
          </Fragment>
        );
      })}
    </>
  );
}
