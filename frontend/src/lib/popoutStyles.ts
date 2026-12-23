// The page's stylesheets in a window of its own (components/overlays/popOutHost). Not by asking the network again: a
// request from the new window can stall or be blocked (a proxy, an interception, a connection pool), and an unstyled
// window is worse than a late one. Each sheet the main page already holds is rebuilt from its rules as a constructed
// sheet of the new window (base URL = the sheet's own, so url() and fonts resolve), adopted in document order; a
// sheet that cannot be read (not loaded yet, another origin) falls back to a cloned `<link>` or `<style>`, which loads
// by itself. Sheets that lazy chunks add later join in their place, and ones taken away go. Where the browser has no
// constructable sheets (jsdom, an old shell) every sheet is cloned.

type Win = Window & typeof globalThis;

const IMPORT_RULE = 3; // CSSRule.IMPORT_RULE

/** `pending` gets one promise per cloned `<link>` (it settles when that link loads or fails): the caller may keep
 *  the window veiled until they do. Returns the call that stops following the page. */
export function mirrorStyles(main: Document, doc: Document, pending: Promise<void>[]): () => void {
  const win = doc.defaultView as Win | null;
  const canAdopt = !!win && typeof win.CSSStyleSheet === "function" && "adoptedStyleSheets" in doc;
  const built = new Map<CSSStyleSheet, CSSStyleSheet[]>();
  const clones = new Map<Node, HTMLElement>();
  const watched = new WeakSet<Node>();

  /** The constructed sheets for `sheet` (its imports first), or null when its rules cannot be read yet. */
  const flatten = (sheet: CSSStyleSheet): CSSStyleSheet[] | null => {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      return null;
    }
    const out: CSSStyleSheet[] = [];
    const own: string[] = [];
    for (const rule of Array.from(rules)) {
      if (rule.type === IMPORT_RULE) {
        const inner = (rule as CSSImportRule).styleSheet;
        const flat = inner ? flatten(inner) : null;
        if (!flat) return null;
        out.push(...flat);
      } else own.push(rule.cssText);
    }
    try {
      const made = new win!.CSSStyleSheet({ baseURL: sheet.href ?? main.baseURI, media: sheet.media.mediaText || undefined });
      made.replaceSync(own.join("\n"));
      out.push(made);
      return out;
    } catch {
      return null;
    }
  };

  const clone = (n: Element): void => {
    if (clones.has(n)) return;
    const isLink = n.tagName === "LINK";
    const copy = doc.createElement(isLink ? "link" : "style");
    if (isLink) {
      (copy as HTMLLinkElement).rel = "stylesheet";
      (copy as HTMLLinkElement).href = (n as HTMLLinkElement).href;
      pending.push(new Promise((done) => {
        copy.addEventListener("load", () => done(), { once: true });
        copy.addEventListener("error", () => done(), { once: true });
      }));
    } else copy.textContent = n.textContent;
    doc.head.appendChild(copy);
    clones.set(n, copy);
  };

  const sync = (): void => {
    const adopted: CSSStyleSheet[] = [];
    const live = new Set<Node>();
    const liveSheets = new Set<CSSStyleSheet>();
    for (const n of Array.from(main.head.children)) {
      const isLink = n.tagName === "LINK" && (n as HTMLLinkElement).rel === "stylesheet";
      if (!isLink && n.tagName !== "STYLE") continue;
      live.add(n);
      const sheet = (n as HTMLLinkElement | HTMLStyleElement).sheet;
      if (isLink && !sheet && !watched.has(n)) {
        watched.add(n);
        n.addEventListener("load", sync, { once: true }); // a sheet still loading joins when it has
      }
      const flat = canAdopt && sheet ? (built.get(sheet) ?? flatten(sheet)) : null;
      if (flat && sheet) {
        built.set(sheet, flat);
        liveSheets.add(sheet);
        adopted.push(...flat);
        clones.get(n)?.remove();
        clones.delete(n);
      } else clone(n);
    }
    for (const [n, copy] of clones) {
      if (live.has(n)) continue;
      copy.remove();
      clones.delete(n);
    }
    for (const s of built.keys()) if (!liveSheets.has(s)) built.delete(s);
    if (canAdopt) doc.adoptedStyleSheets = adopted;
  };
  sync();
  const mo = new MutationObserver(sync);
  mo.observe(main.head, { childList: true });
  return () => mo.disconnect();
}
