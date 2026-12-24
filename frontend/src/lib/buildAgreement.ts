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

/** One sentence naming what disagrees, or null when nothing does. An unknown
 *  SHA (built without git) or a server with no checkout proves nothing. */
export function buildMismatch(info: AboutInfo, version: string, sha: string): string | null {
  const fix = "Rebuild with: cd frontend && npm run build, then reload.";
  if (info.stale) return `This interface is out of date: ${info.stale}. ${fix}`;
  if (version !== "dev" && version !== info.version) {
    return `This interface is version ${version} but the server is ${info.version}. Reload the page; if that does not help, rebuild it.`;
  }
  if (info.commit && sha !== "unknown" && !info.commit.startsWith(sha)) {
    return `This interface was built from ${sha} but the checkout is at ${info.commit.slice(0, 8)}. ${fix}`;
  }
  return null;
}
