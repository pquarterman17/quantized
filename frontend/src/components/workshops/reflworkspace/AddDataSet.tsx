// Reflectometry workspace: "+ Data set". The files in the library that are not bound yet, grouped as they belong together (the
// files of one refl1d stem are one entry). Picking one adds its data sets after the ones that are there. In flow, not a popup.

import { useState } from "react";

import { Button } from "../../primitives";
import type { LibraryGroup } from "./reflWsGroups";
import Icon from "../../../lib/Icon";
import { PLUS } from "../../../lib/glyphPaths";

export default function AddDataSet({ groups, full, onPick }: { groups: LibraryGroup[]; full: boolean; onPick: (g: LibraryGroup) => void }) {
  const [open, setOpen] = useState(false);
  const none = groups.length === 0;
  const why = full ? "The fit takes at most 8 data sets and 32 cross sections." : none ? "Every file in the library is bound already. Import another to add it." : "Add a file from the library as another data set.";
  return (
    <div className="qzk-wsd-add">
      <Button size="sm" disabled={full || none} aria-expanded={open} title={why} onClick={() => setOpen(!open)}>
        <span><Icon d={PLUS} label="Add" /> Data set</span>
      </Button>
      {open && !full && !none && (
        <div className="qzk-wsd-addlist" role="menu" aria-label="Add a data set">
          {groups.map((g) => (
            <button
              key={g.key}
              type="button"
              role="menuitem"
              className="qzk-wsd-additem"
              title={g.files.map((f) => f.name).join(", ")}
              onClick={() => {
                setOpen(false);
                onPick(g);
              }}
            >
              {g.name}
              {g.files.length > 1 ? ` (${g.files.length} files)` : g.sets > 1 ? ` (${g.sets} data sets)` : ""}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
