// The node key the Library selection stands for, or null. Pure: render-time
// callers pass subscribed values, event handlers a fresh getState().

import type { LibraryNodeKey } from "../../lib/libraryHierarchy";
import type { LibrarySelection } from "../../store/libraryPanel";

export function deriveSelectedKey(
  selection: LibrarySelection | null,
  selectedIds: readonly string[],
): LibraryNodeKey | null {
  if (selection) return `${selection.kind}:${selection.id}` as LibraryNodeKey;
  return selectedIds[0] ? `worksheet:${selectedIds[0]}` : null;
}
