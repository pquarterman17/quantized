// Reflectometry workspace: THE status chip of a fit (idle / running / good /
// poor / not converged / stale) and its (?). Clicking the chip toggles the
// message list that the results pane draws in flow beneath it; the chip is
// never a popover over a plot. The state machine is reflWsStatus.ts.

import HelpButton from "../../primitives/HelpButton";
import { TONE_COLOUR } from "../reflectivity/reflFitStatus";
import type { WsStatusChip } from "./reflWsStatus";
import "./reflWsPanes.css";

export const STATUS_HELP_TOPIC = "Reflectivity Fit status";

export default function StatusChip({ chip, open, count, onToggle }: { chip: WsStatusChip; open: boolean; count: number; onToggle: () => void }) {
  return (
    <>
      <button
        type="button"
        className="qzk-wsr-status"
        aria-expanded={open}
        aria-label={`Fit status: ${chip.label}. ${count ? `Show messages (${count}).` : ""}`.trim()}
        title={chip.title}
        data-state={chip.state}
        data-testid="ws-status-chip"
        onClick={onToggle}
      >
        <span className="qzk-wsr-dot" aria-hidden style={{ background: TONE_COLOUR[chip.tone] }} />
        <span>{chip.label}</span>
        {count > 0 && <span style={{ color: "var(--text-faint)" }}>{count}</span>}
      </button>
      <HelpButton topic={STATUS_HELP_TOPIC} label="fit status" />
    </>
  );
}
