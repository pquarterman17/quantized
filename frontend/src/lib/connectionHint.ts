// The real cause and remedy for an error that never reached the backend's code. Import-free on purpose: the store's status line and
// the toasts apply it to every failure, so it must not drag a module (the import summary) into the eager bundle.

/** The real cause and remedy for an error that never reached the backend's
 *  code — the server is down (`fetch` rejected: "Failed to fetch" in Chrome,
 *  "NetworkError…" in Firefox, "Load failed" in Safari) or this page's token
 *  is stale (a relaunched `qz` mints a new one, so every call is 401) — as a
 *  " — …" suffix, or "" for any other error. Shared by the import summary and
 *  the workshops' own error lines (Curve Fit, Peaks), which said only
 *  "Failed to fetch". */
export function connectionHint(message: string): string {
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return " — the qz server is not responding (if you relaunched qz, reload this page)";
  }
  return /invalid API token/i.test(message) ? " — qz was relaunched; reload this page" : "";
}

/** `message` with the real cause and remedy appended when it is a bare network failure ("Failed to fetch"), so a
 *  failure toast or status line from ANY command says the qz server stopped answering instead of a raw browser
 *  string. Idempotent: a message that already carries the hint is returned as is. */
export function withConnectionHint(message: string): string {
  if (/qz server is not responding|qz was relaunched/.test(message)) return message;
  if (/\b(chunk|module|script|asset|stylesheet|font|image)\b[^:]{0,20}\bload failed/i.test(message)) return message; // a code chunk that would not load is not the server going away
  return message + connectionHint(message);
}
