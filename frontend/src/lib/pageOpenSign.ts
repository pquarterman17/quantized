// Open a page behind the Stage's sign (components/Stage/PageOpeningSign.tsx). A large imported page applies and draws
// in long tasks, so the browser must get a frame to paint the sign BEFORE they start: one requestAnimationFrame (the
// frame is about to paint) then a setTimeout(0) (the paint has happened). The sign then stays until the first draw has
// landed: a plot canvas that was not on the Stage before the apply exists, or (a page with no new canvas) the Stage's
// DOM has been still for STILL_MS; and in both cases no deferred apply (source books, apply chunk) and no page fetch
// is running. A ceiling keeps the sign from staying for good.
import { originApplyDeferred } from "../store/originApplyDeferred";
import { beginOp, endOp, OPENING_PAGE_OP, usePendingOps } from "../store/pendingOps";

const CEILING_MS = 20_000;
export const STILL_MS = 400;
// A torn-down test environment has no requestAnimationFrame either: fall back to a timer rather than throw.
const nextFrame = () =>
  new Promise<void>((r) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
const afterPaint = () => nextFrame().then(() => new Promise<void>((r) => setTimeout(r, 0)));
// A page opened as a test environment is torn down has no document: the sign then ends rather than throwing.
const hasDom = () => typeof document !== "undefined" && typeof MutationObserver !== "undefined";
const stage = () => (hasDom() ? document.querySelector(".qzk-stage-cell, .qzk-wl") : null);

/** Watch the Stage from now on. `landed()` says whether the first draw of what was opened has happened. */
export function watchFirstDraw(): { landed: () => boolean; stop: () => void } {
  if (!hasDom()) return { landed: () => true, stop: () => {} };
  const root = stage();
  const before = new Set(root?.querySelectorAll("canvas"));
  let lastChange = performance.now();
  const observer = new MutationObserver(() => { lastChange = performance.now(); });
  if (root) observer.observe(root, { childList: true, subtree: true, attributes: true });
  return {
    stop: () => observer.disconnect(),
    landed: () => {
      if (originApplyDeferred() || usePendingOps.getState().ops.some((o) => o.label.startsWith("Loading page"))) return false;
      return [...(stage()?.querySelectorAll("canvas") ?? [])].some((c) => !before.has(c)) || performance.now() - lastChange > STILL_MS;
    },
  };
}

/** Show the sign, let it paint, run `apply`, and hold the sign until `landed()` (default: the first draw). */
export async function openPageWithSign(apply: () => void, landed?: () => boolean): Promise<void> {
  const op = beginOp(OPENING_PAGE_OP);
  let watch: ReturnType<typeof watchFirstDraw> | null = null;
  try {
    await afterPaint();
    watch = landed ? null : watchFirstDraw();
    apply();
    await nextFrame();
    await nextFrame();
    const done = landed ?? watch!.landed;
    const until = Date.now() + CEILING_MS;
    while (!done() && Date.now() < until) await afterPaint();
  } finally {
    watch?.stop();
    endOp(op);
  }
}
