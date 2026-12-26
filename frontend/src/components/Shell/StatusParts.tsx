// The status bar's interactive parts (GUI redesign 4.3): the last edit with an Undo link, the cursor's x and y on the
// focused graph, the way into the list of recent notifications, and technique guidance (the status-bar chip, and the
// "What is this?" row App draws above the workspace). Loaded after the app (bundle budget): StatusBar and App draw
// each one through the default export.

import { useState } from "react";

import { namedHistoryLabel } from "../../lib/historyLabel";
import { lazyRegion } from "../../lib/lazyRegion";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { useCommands } from "../../store/commands";
import { useCursorPosition } from "../../store/cursorPosition";
import { useLearningDialogs } from "../../store/learningDialogs";
import { notificationCounts, useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import { Button } from "../primitives/ButtonSelect";

/** The edit Undo would take back now. Undo runs the Edit menu's own command, so both say and do the same. */
function StatusLastAction() {
  const label = useApp((s) => namedHistoryLabel(s.history, s.history.length - 1, s.datasets));
  const undo = useCommands((s) => s.menuCommands.find((c) => c.id === "history-undo"));
  if (!label || !undo) return null;
  return (
    <span className="qzk-status-last" title={`Last edit: ${label}`}>
      <span>{label}</span>
      <Button variant="bare" type="button" className="qzk-status-link" aria-label="Undo last edit" title={`Undo ${label}`} onClick={() => void runLazy("Loading Undo…", () => import("../../store/commandsRun")).then((m) => m.runAction(undo), onLoadFailure)}>
        Undo
      </Button>
    </span>
  );
}

/** Not a live region: it changes with every pointer move, and the plot has its own keyboard readout. */
function StatusCursor() {
  const at = useCursorPosition((s) => s.at);
  if (!at) return null;
  return (
    <span className="qzk-status-cursor" data-testid="status-cursor" title={at.curve ? `Nearest curve: ${at.curve}` : undefined}>
      x {at.x}, y {at.y}
      {at.curve && <span className="curve"> · {at.curve}</span>}
    </span>
  );
}

const errors = () => notificationCounts().errorCount;
/** Errors already looked at. Outside the button: one raised before this chunk arrived must still mark it. */
let readErrors = 0;

/** Opens Help's list of recent messages; a dot says an error came in since it was last opened. */
function NotificationsButton() {
  const count = useToasts(errors); // a push changes the store after its counter: this re-reads it
  const [seen, setSeen] = useState(readErrors);
  const show = useLearningDialogs((s) => s.show);
  const unread = count > seen;
  const name = unread ? "Notifications (new error)" : "Notifications";
  return (
    <Button variant="bare"
      type="button"
      className="qzk-status-link note"
      aria-label={name}
      title={`${name}: the messages since the app opened`}
      data-unread={unread ? "" : undefined}
      onClick={() => {
        setSeen((readErrors = count));
        show("hints");
      }}
    >
      <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M4 11.5V7a4 4 0 018 0v4.5M2.5 11.5h11M6.8 13.8h2.4" />
      </svg>
    </Button>
  );
}

// Their own chunk, so what they read is listed here and not in the startup chunk's preload table (bundle budget).
const TechniqueChip = lazyRegion<object>(() => import("./TechniqueChip"), "Technique", null);
const TechniqueBanner = lazyRegion<object>(() => import("./TechniqueBanner"), "What is this?", null);

/** The bar's last group: the technique chip, then the way into the notifications. */
function StatusEnd() {
  return (
    <>
      <TechniqueChip />
      <NotificationsButton />
    </>
  );
}

const PARTS = { last: StatusLastAction, cursor: StatusCursor, notes: StatusEnd, ask: TechniqueBanner };

export default function StatusPart({ part }: { part: keyof typeof PARTS }) {
  const Part = PARTS[part];
  return <Part />;
}
