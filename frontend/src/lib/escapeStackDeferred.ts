// The half of `./escapeStack` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./escapeStack` re-exports it, so importers name that module.

import { ownerWin } from "./ownDocument";
import { stack, orderInnermostFirst, offer, listeners } from "./escapeStack";

/** A document is about to be dropped (its window is closing): offer every surface standing in it an Escape, innermost
 *  first, so each takes its own cancel path (a confirm resolves false, a dialog closes), then forget what is left.
 *  Nothing below a surface that declines is skipped: the point is that none stays registered for a dead document. */
export function releaseDocumentSurfaces(doc: Document): void {
  const mine = orderInnermostFirst(doc);
  const event = new (ownerWin(doc) as Window & typeof globalThis).KeyboardEvent("keydown", { key: "Escape", bubbles: true });
  for (const entry of mine) offer(entry, event);
  for (const entry of mine) {
    const at = stack.indexOf(entry);
    if (at !== -1) stack.splice(at, 1);
  }
  const held = listeners.get(doc);
  if (held) {
    held.off();
    listeners.delete(doc);
  }
}
