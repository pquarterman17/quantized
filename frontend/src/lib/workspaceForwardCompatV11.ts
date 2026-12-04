// The v11 rung of the `.dwk` version ladder: split out of workspaceForwardCompat.ts (module-size ceiling). See
// `NEW_SINCE_V046RC3` in workspaceRungSets.ts for what belongs here and when the set freezes.

import { featuresV034WouldDrop } from "./workspaceForwardCompat";
import { NEW_SINCE_V046RC3 } from "./workspaceRungSets";

/** The gated features in `doc` that v0.46.0 and earlier (which accept v10) would lose (see NEW_SINCE_V046RC3). */
export function featuresV046Rc3WouldDrop(doc: unknown): string[] {
  return featuresV034WouldDrop(doc).filter((f) => NEW_SINCE_V046RC3.has(f));
}
