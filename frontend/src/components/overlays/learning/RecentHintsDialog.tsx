// View > Notifications: the last status messages and toasts of this session
// (store/hintLog.ts), newest first. Memory only; Clear empties it.

import { useHintLog, type HintEntry, type HintTone } from "../../../store/hintLog";
import { Button } from "../../primitives";
import LearningModal from "./LearningModal";

const TONE: Record<HintTone, string> = { ok: "", info: "", warn: "warning", danger: "problem" };
const time = (at: number): string => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** The toast's own action button, run through the same handler as the live toast. The dialog closes after it
 *  runs: an action that opens a dialog or moves focus must not land behind this modal. */
function ReplayButton({ entry, onRan }: { entry: HintEntry; onRan: () => void }) {
  const replay = useHintLog((s) => s.replay);
  const label = entry.replay!.action.label;
  return (
    <Button
      className="qz-sm"
      style={{ marginLeft: 8 }}
      disabled={!!entry.used}
      aria-label={`${label}: ${entry.text}`}
      title={entry.used ? "Already used" : "Same as the button the notification showed"}
      onClick={() => { if (replay(entry.id)) onRan(); }}
    >
      {entry.used ? `${label} (done)` : label}
    </Button>
  );
}

export default function RecentHintsDialog({ onClose }: { onClose: () => void }) {
  const entries = useHintLog((s) => s.entries);
  const clear = useHintLog((s) => s.clear);
  const rows = [...entries].reverse();
  return (
    <LearningModal title="Notifications" onClose={onClose} wide footer={<Button onClick={clear} disabled={!rows.length} disabledReason={!rows.length && "There are no notifications to clear."}>Clear hints</Button>}>
      <p className="qzk-helptext">Status messages and notifications since the app started, kept in memory only. They are gone when you quit.</p>
      {rows.length === 0 ? (
        <p className="qzk-helptext" role="status">Nothing yet. Messages appear here as the app shows them.</p>
      ) : (
        <ul aria-label="Notifications" style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 360, overflowY: "auto" }}>
          {rows.map((e) => (
            <li key={e.id} style={{ display: "flex", gap: 10, padding: "4px 0", borderBottom: "1px solid var(--border)" }}>
              <span style={{ fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums", color: "var(--text-faint)", whiteSpace: "nowrap" }}>{time(e.at)}</span>
              <span style={{ flex: 1 }}>
                {TONE[e.tone] && <strong>{TONE[e.tone]}: </strong>}
                {e.text}
                {e.replay
                  ? <ReplayButton entry={e} onRan={onClose} />
                  : e.actions.map((a) => <span key={a} className="qzk-helptext" style={{ marginLeft: 8 }}>(offered: {a})</span>)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </LearningModal>
  );
}
