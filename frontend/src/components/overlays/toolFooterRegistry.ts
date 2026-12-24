// What a mounted ToolFooter exposes to the frame around it (the Escape key
// cancels a running job before it closes the window). Kept apart from the
// component so the frame does not pull the footer's chunk.

const cancels = new WeakMap<Element, () => (() => void) | undefined>();

export function setFooterCancel(el: Element, read: () => (() => void) | undefined): () => void {
  cancels.set(el, read);
  return () => void cancels.delete(el);
}

/** Cancel the running job of a footer inside `scope`; false when nothing is running. */
export function cancelRunningIn(scope: Element | null): boolean {
  for (const el of scope?.querySelectorAll("[data-tool-footer]") ?? []) {
    const cancel = cancels.get(el)?.();
    if (cancel) {
      cancel();
      return true;
    }
  }
  return false;
}
