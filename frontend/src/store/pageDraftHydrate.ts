// What a project load puts back of the Figure Page window's saved session (lib/pageDraft.ts): the session itself, and the
// window open so it can be seen, because a draft nobody can see is work the user would think was lost.
//
// A file with NO draft closes the window and clears the session. Since the session is saved with the project, one left
// over from the project open before would otherwise be written into this project at its next save, pointing at the old
// project's plot windows. The window must close, not only lose its session: the view falls back to the session it was
// first opened with (components/workshops/figurepage/usePageSession.ts) and would write it back on its next edit.

import type { PageDraft } from "../lib/pageDraft";
import type { PageSession } from "./pageDocuments";

let restoreSeq = 0;

export function pageDraftHydration(draft: PageDraft | undefined): { pageSession: PageSession | null; figurePageOpen: boolean } {
  if (!draft) return { pageSession: null, figurePageOpen: false };
  return { pageSession: { key: `pagesession-restored-${Date.now().toString(36)}-${++restoreSeq}`, ...draft }, figurePageOpen: true };
}
