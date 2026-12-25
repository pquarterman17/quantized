// The v11 rung of the `.dwk` version ladder: split out of workspaceForwardCompat.ts (module-size ceiling). See
// `NEW_SINCE_V046RC3` in workspaceRungSets.ts for what belongs here and when the set freezes.

import { featuresV034WouldDrop } from "./workspaceForwardCompat";
import { NEW_SINCE_V046RC3, NEW_SINCE_V049, NEW_SINCE_V050, NEW_SINCE_V061 } from "./workspaceRungSets";

/** The gated features in `doc` that v0.46.0 and earlier (which accept v10) would lose (see NEW_SINCE_V046RC3). */
export function featuresV046Rc3WouldDrop(doc: unknown): string[] {
  return featuresV034WouldDrop(doc).filter((f) => NEW_SINCE_V046RC3.has(f));
}

/** The gated features in `doc` that v0.49.0 and earlier (v0.47.0-v0.49.0 accept v11) would lose (see NEW_SINCE_V049). */
export function featuresV049WouldDrop(doc: unknown): string[] {
  return featuresV034WouldDrop(doc).filter((f) => NEW_SINCE_V049.has(f));
}

/** The gated features in `doc` that v0.50.0 and earlier (v0.50.0 accepts v12) would lose (see NEW_SINCE_V050). */
export function featuresV050WouldDrop(doc: unknown): string[] {
  return featuresV034WouldDrop(doc).filter((f) => NEW_SINCE_V050.has(f));
}

/** The gated features in `doc` that v0.61.0 and earlier (which accept v13) would lose (see NEW_SINCE_V061). */
export function featuresV061WouldDrop(doc: unknown): string[] {
  return featuresV034WouldDrop(doc).filter((f) => NEW_SINCE_V061.has(f));
}
