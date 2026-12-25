// F2 on a focused Tree row: the row of its own kind opens its rename box (artifacts use their menu's prompt).

import { askRename } from "../../lib/renameActive";
import type { LibraryNode } from "../../lib/libraryHierarchy";
import { isArtifactNode, runArtifactAction } from "./artifactContextActions";

export function renameRow(node: LibraryNode): void {
  if (isArtifactNode(node)) runArtifactAction(node, "artifact.rename");
  else if (node.kind === "worksheet") askRename({ id: node.entityId });
  else askRename({ id: null, key: node.key });
}
