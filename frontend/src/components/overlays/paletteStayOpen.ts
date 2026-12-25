// Ctrl+Enter keeps the palette open, unless the command opens a dialog. Many load their code first, so the
// dialog can arrive well after the run: watch for it rather than looking once.

import { ownerDoc, ownerWin } from "../../lib/ownDocument";

/** Another dialog is up: every dialog and confirm sits on its own backdrop. */
export function foreignDialog(mine: Element | null): boolean {
  return [...ownerDoc(mine).querySelectorAll(".qz-overlay-backdrop")].some((el) => !el.contains(mine));
}

/** Call `found` once a foreign dialog appears; the returned function stops watching. */
export function watchForDialog(mine: Element | null, found: () => void): () => void {
  const observer = new (ownerWin(mine) as Window & typeof globalThis).MutationObserver(() => {
    if (!foreignDialog(mine)) return;
    observer.disconnect();
    found();
  });
  observer.observe(ownerDoc(mine).body, { childList: true, subtree: true });
  return () => observer.disconnect();
}
