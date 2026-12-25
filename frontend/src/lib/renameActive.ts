/** F2 and "New folder" ask a Library row to open its rename box. The row whose dataset id (`id`) or Library key
 *  (`key`) is named claims the ask, once (a dataset listed twice opens one box). `fresh`: a folder just created,
 *  whose box removes it again on Escape. */
import { useEffect, useRef } from "react";

export const RENAME_ACTIVE_EVENT = "qz:rename-active";

export interface RenameAsk {
  id: string | null;
  key?: string;
  fresh?: boolean;
  hit: boolean;
}

export function askRename(ask: Omit<RenameAsk, "hit">): boolean {
  const detail: RenameAsk = { ...ask, hit: false };
  window.dispatchEvent(new CustomEvent(RENAME_ACTIVE_EVENT, { detail }));
  return detail.hit;
}

/** A row's side of `askRename`, by Library key. */
export function useRenameRequest(key: string, start: (ask: RenameAsk) => void): void {
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    const onAsk = (ev: Event): void => {
      const ask = (ev as CustomEvent<RenameAsk>).detail;
      if (ask.hit || ask.key !== key) return;
      ask.hit = true;
      startRef.current(ask);
    };
    window.addEventListener(RENAME_ACTIVE_EVENT, onAsk); // own-document: main-only (an app event, not DOM; the Library is in the main window)
    return () => window.removeEventListener(RENAME_ACTIVE_EVENT, onAsk); // own-document: main-only (pairs with the line above)
  }, [key]);
}
