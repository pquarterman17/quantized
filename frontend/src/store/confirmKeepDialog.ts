// The half of `./confirmDialog` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./confirmDialog` re-exports it, so importers name that module.

import { useConfirm } from "./confirmDialog";

/** Unkept changes on the way out: [Cancel] [Discard] [Keep]. null = Cancel,
 *  Escape or the backdrop: nothing is kept or thrown away. */
export function askKeepOrDiscard(title: string, message: string): Promise<"keep" | "discard" | null> {
  return new Promise((resolve) => {
    useConfirm.getState().open(title, message, "Keep", false, (ok) => resolve(ok ? "keep" : null));
    useConfirm.setState({ alt: { label: "Discard", run: () => resolve("discard") } });
  });
}
