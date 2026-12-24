// The Trash row at the bottom of the Library: how many of this project's deleted items can be restored, and the
// way into the list. Lazy (Library.tsx).

import { useApp } from "../../store/useApp";
import { visibleTrash } from "../../lib/trashVisible";

export default function LibraryTrashRow() {
  const n = useApp((s) => visibleTrash(s).length);
  const open = useApp((s) => s.setTrashOpen);
  return (
    <button type="button" className="qzk-lib-trash" onClick={() => open(true)} title="Deleted items, kept until you close the project">
      <span aria-hidden="true">⌫</span> Trash <span className="qzk-lib-trash-count">{n}</span>
    </button>
  );
}
