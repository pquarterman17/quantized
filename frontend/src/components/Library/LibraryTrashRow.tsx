// The Trash row at the bottom of the Library: how many of this project's deleted items can be restored, and the
// way into the list. Lazy (Library.tsx).

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";

import { useApp } from "../../store/useApp";
import { trashSlices, visibleTrash } from "../../lib/trashVisible";
import { Button } from "../primitives/ButtonSelect";
import Icon from "../primitives/Icon";
import { TRASH } from "../../lib/glyphPathsPanels";

export default function LibraryTrashRow() {
  const slices = useApp(useShallow(trashSlices));
  const n = useMemo(() => visibleTrash(slices).length, [slices]);
  const open = useApp((s) => s.setTrashOpen);
  return (
    <Button type="button" variant="bare" className="qzk-lib-trash" onClick={() => open(true)} title="Deleted items, kept until you close the project">
      <span aria-hidden="true"><Icon d={TRASH} /></span> Trash <span className="qzk-lib-trash-count">{n}</span>
    </Button>
  );
}
