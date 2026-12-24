// Can this backend drive Origin over COM (Windows with Origin installed)? Asked at startup (main.tsx), so
// File > Export can leave "Send to Origin" out where it can never work. The backend's answer decides, not the
// browser's platform. Unknown (not answered, or no backend) counts as no; a failed probe is asked again.

import { originComStatus } from "./api";

let available: boolean | undefined;
let asking = false;
let failed = false;

export function probeOriginCom(): void {
  if (asking || available !== undefined) return;
  asking = true;
  void Promise.resolve()
    .then(originComStatus)
    .then(
      (r) => void (available = r.available),
      () => void (failed = true),
    )
    .finally(() => void (asking = false));
}

export function originComAvailable(): boolean {
  if (failed) probeOriginCom(); // the next menu build retries (the backend may still have been starting)
  return available === true;
}
