// A Library open of an imported page runs behind the Stage's sign (lib/pageOpenSign.ts), so its apply lands a frame or two
// after the click. Await this after the click and assert as before.
import { expect, vi } from "vitest";

import { OPENING_PAGE_OP, usePendingOps } from "../store/pendingOps";

export const pageOpened = (): Promise<void> =>
  vi.waitFor(() => expect(usePendingOps.getState().ops.some((o) => o.label === OPENING_PAGE_OP)).toBe(false), { timeout: 5000 });
