// Can this backend drive Origin over COM (Windows with Origin installed)? Asked
// once when the File commands are built, so File > Export can leave "Send to
// Origin" out where it can never work. Unknown (not answered, or no backend)
// counts as no.

import { originComStatus } from "./api";

let available: boolean | undefined;
let asked = false;

export function probeOriginCom(): void {
  // COM exists only on Windows: elsewhere nothing is asked.
  if (asked || !/^Win/.test(navigator.platform)) return;
  asked = true;
  try {
    void originComStatus().then(
      (r) => void (available = r.available),
      () => void (asked = false),
    );
  } catch {
    asked = false;
  }
}

export const originComAvailable = (): boolean => available === true;
