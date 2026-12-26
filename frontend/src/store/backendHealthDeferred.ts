// The half of `./backendHealth` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./backendHealth` re-exports it, so importers name that module.

import { BACKEND_UNREACHABLE, lastRecorded, type BackendInfo } from "./backendHealth";

/** The most recently recorded identity plus its age, or `BACKEND_UNREACHABLE`
 *  with a null age if the startup probe has not answered yet (or never ran —
 *  e.g. a test that never mounts `App`). Synchronous: the collector must not
 *  await this. Age is computed HERE, against the current clock, not cached
 *  from record time — see the header above. */
export function getBackendHealth(): BackendInfo {
  if (lastRecorded === null) return { ...BACKEND_UNREACHABLE, ageSec: null };
  const ageSec = Math.max(0, Math.round((Date.now() - lastRecorded.recordedAt) / 1000));
  return { ...lastRecorded.info, ageSec };
}
