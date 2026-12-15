// What a project load puts back of the Figure Page window's saved session (lib/pageDraft.ts): the session itself, and the
// window open so it can be seen, because a draft nobody can see is work the user would think was lost. Nothing when the
// file holds no draft: the window and session the app already has are left alone, as before the key existed.

import type { PageDraft } from "../lib/pageDraft";
import type { PageSession } from "./pageDocuments";

let restoreSeq = 0;

export function pageDraftHydration(draft: PageDraft | undefined): { pageSession: PageSession; figurePageOpen: true } | Record<string, never> {
  if (!draft) return {};
  return { pageSession: { key: `pagesession-restored-${Date.now().toString(36)}-${++restoreSeq}`, ...draft }, figurePageOpen: true };
}
