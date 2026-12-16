// The status bar's words for a dropped server connection. The amber dot alone said nothing, and a startup
// "backend ready" lingering beside it said the opposite: after the connection has been down for a few
// seconds (not the instant before the first socket opens), the bar says so and that it is retrying.
import { useEffect, useState } from "react";

/** How long the connection must stay down before the bar says so, ms. */
export const OFFLINE_LABEL_DELAY_MS = 3000;

export const OFFLINE_LABEL = "server not responding — retrying";

/** `OFFLINE_LABEL` while the connection has been down for `OFFLINE_LABEL_DELAY_MS`, else "". */
export function useOfflineLabel(connected: boolean): string {
  const [down, setDown] = useState(false);
  useEffect(() => {
    if (connected) {
      setDown(false);
      return;
    }
    const t = setTimeout(() => setDown(true), OFFLINE_LABEL_DELAY_MS);
    return () => clearTimeout(t);
  }, [connected]);
  return down && !connected ? OFFLINE_LABEL : "";
}
