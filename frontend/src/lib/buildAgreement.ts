// Does the bundle in this window belong to the server answering it?
// (components/overlays/AboutDialog). Lazy with the dialog.

export interface AboutInfo {
  version: string;
  commit: string | null;
  python: string;
  platform: string;
  license: string;
  built: string | null;
  stale: string | null;
}

/** One sentence naming what disagrees, or null when nothing does. `dev`: the
 *  interface is the live dev server, so the built bundle's age says nothing.
 *  The checkout's commit alone proves nothing either (a commit that leaves the
 *  frontend sources alone changes no bundle): `stale` is the server's answer. */
export function buildMismatch(info: AboutInfo, version: string, dev = false): string | null {
  if (info.stale && !dev) return `This interface may be out of date: ${info.stale}. Rebuild with: cd frontend && npm run build, then reload.`;
  if (version !== "dev" && version !== info.version) {
    return `This interface is version ${version} but the server is ${info.version}. Reload the page; if that does not help, rebuild it.`;
  }
  return null;
}
