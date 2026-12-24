// Help > About: what is running, so a stale build is visible from inside the
// app. A read-only modal in the ShortcutsDialog shape.

import { useEffect, useId, useRef, useState } from "react";

import { getJSON } from "../../lib/api/http";
import { buildMismatch, type AboutInfo } from "../../lib/buildAgreement";
import { APP_VERSION, BUILD_SHA } from "../../lib/buildInfo";
import { useEscapeSurface } from "../../lib/escapeStack";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { setAboutOpen, useAboutDialog } from "../../store/aboutDialog";
import { Button } from "../primitives";
import { DialogSurface } from "./DialogSurface";
import { useDialogFocus } from "./useDialogFocus";

const REPO = "https://github.com/pquarterman17/quantized";

/** `dev`: served live by `qz --dev`, so no built bundle is on screen. */
export default function AboutDialog({ dev = import.meta.env.DEV && import.meta.env.MODE !== "test" }: { dev?: boolean }) {
  const open = useAboutDialog((s) => s.open);
  const ref = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const [info, setInfo] = useState<AboutInfo | "unavailable" | null>(null);

  useEscapeSurface("modal", () => (setAboutOpen(false), true), open);
  useDialogFocus(ref, open);
  useEffect(() => {
    if (!open) return;
    setInfo(null);
    getJSON<AboutInfo>("/api/about").then(setInfo, () => setInfo("unavailable"));
  }, [open]);

  if (!open) return null;

  const server = info && info !== "unavailable" ? info : null;
  const warning = server && buildMismatch(server, APP_VERSION, dev);
  const unknown = info === null ? "…" : "not available";
  const rows: [string, string][] = [
    ["Version", APP_VERSION],
    ["Build commit", BUILD_SHA],
    ["Built", dev ? "development server" : server?.built ? new Date(server.built).toLocaleString() : unknown],
    ["Server version", server?.version ?? unknown],
    ["Python", server?.python ?? unknown],
    ["Platform", server?.platform ?? unknown],
    ["Licence", server?.license ?? "Apache-2.0"],
  ];

  return (
    <DialogSurface>
      <div className="qz-overlay-backdrop" onMouseDown={() => setAboutOpen(false)}>
        <div
          className="qzk-glass qz-dialog"
          style={{ maxWidth: 480 }}
          role="dialog"
          aria-labelledby={titleId}
          ref={ref}
          tabIndex={-1}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <h2 id={titleId}>About Quantized</h2>
          {warning && (
            <p role="alert" style={{ marginTop: 8, color: "var(--warn)" }}>
              {warning}
            </p>
          )}
          <table className="qz-table" style={{ marginTop: 10 }}>
            <tbody>
              {rows.map(([name, value]) => (
                <tr key={name}>
                  <td style={{ color: "var(--text-dim)" }}>{name}</td>
                  <td style={{ fontFamily: "var(--font-mono)" }}>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ marginTop: 10, display: "flex", gap: 16 }}>
            <a style={{ color: "var(--accent)" }} href={`${REPO}#readme`} target="_blank" rel="noopener noreferrer">Documentation</a>
            <a style={{ color: "var(--accent)" }} href={`${REPO}/blob/main/CHANGELOG.md`} target="_blank" rel="noopener noreferrer">Changelog</a>
          </p>
          <div className="qz-btn-row">
            <Button onClick={() => void runLazy("Loading diagnostics…", () => import("../../commands/aboutDiagnostics")).then((m) => m.copyAboutDiagnostics(), onLoadFailure)}>
              Copy diagnostics
            </Button>
            <Button variant="primary" onClick={() => setAboutOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </DialogSurface>
  );
}
