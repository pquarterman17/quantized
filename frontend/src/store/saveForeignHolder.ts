// Another window's lock record, as last seen, is not repeated as a refusal
// without being read again: that window may have closed since.

import { classifyLock } from "../lib/lockState";
import { useProjectLock } from "./projectLock";

export async function recheckForeignHolder(path: string): Promise<void> {
  const held = useProjectLock.getState();
  if (held.path !== path || held.record === null || held.record.instanceId === held.instanceId) return;
  const record = await held.provider.read(path).catch(() => held.record);
  if (useProjectLock.getState().record !== held.record) return; // something newer was learned meanwhile
  // Gone: the Save dialog is the way on. Still there: say what it is now.
  useProjectLock.setState(
    record === null
      ? { status: "unlocked", record: null, needsSaveDialog: true }
      : { status: classifyLock(record, held.instanceId, Date.now()), record },
  );
}
