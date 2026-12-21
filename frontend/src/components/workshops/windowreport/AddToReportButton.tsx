// "Add to report" for the analysis windows (Scherrer, Williamson-Hall, Pawley, film thickness, hysteresis,
// Curie-Weiss, transition). One button for all of them: the window gives a function that reads what it shows
// NOW (null when there is nothing to send); the report builder is loaded only on the click.

import { useState } from "react";

import { Button } from "../../primitives";
import type { WindowReportSource } from "../../../store/windowReportSend";

export default function AddToReportButton({ build, disabled, reason, style }: {
  build: () => WindowReportSource | null | Promise<WindowReportSource | null>;
  disabled?: boolean;
  /** Why the button is off (the result is out of date, nothing was run yet). */
  reason?: string | null;
  style?: React.CSSProperties;
}) {
  const [busy, setBusy] = useState(false);
  const click = async (): Promise<void> => {
    setBusy(true);
    try {
      const src = await build();
      if (src) await (await import("../../../store/windowReportSend")).sendWindowReport(src);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="sm" style={style} disabled={disabled || busy} onClick={() => void click()}
      title={reason ?? "Add the result, its settings, the warnings and the figure to a new report"}>
      {busy ? "Adding…" : "Add to report"}
    </Button>
  );
}
