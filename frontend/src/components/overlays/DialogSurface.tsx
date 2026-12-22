// Where a dialog stands: in the document that was focused when it opened
// (plans/MULTI_WINDOW_PLAN.md, "dialogs appear in the window that was focused").
// In the main window it renders its children in place, exactly as before; for
// another document it portals them to that document's body. Mount it where the
// dialog's backdrop is returned, so it is created (and its document chosen)
// when the dialog opens, not when the app starts.
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { focusedDoc } from "../../lib/focusedDoc";

export function DialogSurface({ children }: { children: ReactNode }) {
  const [doc] = useState(focusedDoc);
  return doc === document ? <>{children}</> : createPortal(children, doc.body);
}
