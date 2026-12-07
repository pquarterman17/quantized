// The Stage's own sign while a page (an imported Origin graph) is being opened: from the choice until the first draw.
// It mounts at once but is invisible for PAGE_SIGN_DELAY_MS (a CSS animation delay, not a timer, so it still appears
// while the main thread is busy), and a page that draws sooner removes it before it was ever seen.
import { OPENING_PAGE_OP, usePendingOps } from "../../store/pendingOps";

export const PAGE_SIGN_DELAY_MS = 150;

export default function PageOpeningSign() {
  const on = usePendingOps((s) => s.ops.some((o) => o.label === OPENING_PAGE_OP));
  return on ? <div className="qzk-stage-busy" style={{ animationDelay: `${PAGE_SIGN_DELAY_MS}ms` }} aria-hidden="true"><span><i />Opening page…</span></div> : null;
}
