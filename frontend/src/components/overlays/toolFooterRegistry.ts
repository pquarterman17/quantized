// What a mounted ToolFooter exposes to the frame around it (the Escape key
// cancels a running job, and never closes over one). Kept apart from the
// component so the frame does not pull the footer's chunk.

/** A footer's running job: `cancel` is absent when it cannot be stopped. */
type Running = { cancel?: () => void };
const running = new WeakMap<Element, () => Running | undefined>();

export function setFooterRun(el: Element, read: () => Running | undefined): () => void {
  running.set(el, read);
  return () => void running.delete(el);
}

/** Escape's first duty in a frame. "cancelled": a footer's job was stopped;
 *  "running": one is busy with no way to stop it, so the window must stay (its
 *  result would be thrown away); "idle": nothing is running. */
export function escapeRunIn(scope: Element | null): "cancelled" | "running" | "idle" {
  let state: "running" | "idle" = "idle";
  for (const el of scope?.querySelectorAll("[data-tool-footer]") ?? []) {
    const job = running.get(el)?.();
    if (!job) continue;
    if (job.cancel) {
      job.cancel();
      return "cancelled";
    }
    state = "running";
  }
  return state;
}
