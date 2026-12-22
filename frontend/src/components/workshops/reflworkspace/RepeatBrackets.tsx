// Model pane: the repeat brackets in the layer table's 16 px gutter. A bracket spans the rows of a group; the count
// reads "×20" along it, and clicking the count selects the group and puts the cursor in its count field.

import type { RowBox } from "./layerLook";

export interface BracketGroup {
  id: string;
  firstId: string;
  lastId: string;
  count: number;
}

export default function RepeatBrackets({ groups, rows, selectedGroupId, onEdit }: { groups: readonly BracketGroup[]; rows: readonly RowBox[]; selectedGroupId: string | undefined; onEdit: (groupId: string) => void }) {
  return (
    <>
      {groups.map((g) => {
        const a = rows.find((r) => r.id === g.firstId);
        const b = rows.find((r) => r.id === g.lastId);
        if (!a || !b) return null;
        const height = b.top + b.height - a.top;
        return (
          <div key={g.id} className={`qzk-ws-bracket${g.id === selectedGroupId ? " qzk-ws-sel" : ""}`} style={{ top: a.top, height }} data-testid="ws-bracket">
            <button type="button" className="qzk-ws-bracket-count" aria-label={`Repeated ${g.count} times, edit the count`} title={`Repeated ${g.count} times. Click to change.`} onClick={() => onEdit(g.id)}>
              ×{g.count}
            </button>
          </div>
        );
      })}
    </>
  );
}
