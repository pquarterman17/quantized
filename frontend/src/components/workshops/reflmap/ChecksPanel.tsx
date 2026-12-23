// The list the verdict chip opens: a mark and a short line per check, the
// detail on hover.

import type { CheckReport, Status } from "./reflMapChecks";

export const MARK: Record<Status, string> = { ok: "✓", note: "–", warn: "!", fail: "✕" };
export const TONE: Record<CheckReport["verdict"], Status> = { ok: "ok", check: "warn", fail: "fail" };

export default function ChecksPanel({ report }: { report: CheckReport }) {
  return (
    <ul className="qzk-rm-checks" aria-label="Checks">
      {report.lines.map((l) => (
        <li key={l.id} data-status={l.status} title={l.hover} tabIndex={0}>
          <span className={`qzk-rm-mark qzk-rm-${l.status}`} aria-hidden="true">{MARK[l.status]}</span>
          {l.text}
        </li>
      ))}
    </ul>
  );
}
