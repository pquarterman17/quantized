// The one card for every file that could not be imported (plan 6.4): what was
// wrong with which file, and the answers that apply to it. Not modal -- the app
// stays usable and the card stays until each file is answered or skipped. Hide
// (or Escape) collapses it without answering. From the keyboard: it takes focus
// when it appears if nothing else holds it, and an answered row passes focus on
// -- never to <body>, where Delete removes the active dataset.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  canReadAsText,
  copyImportDetails,
  importProblemWithOptions,
  skipAllImportProblems,
  skipImportProblem,
} from "../../../lib/importProblems";
import { useEscapeSurface } from "../../../lib/escapeStack";
import { ownerDoc } from "../../../lib/ownDocument";
import { useImportSurfaces, type ImportProblem } from "../../../store/importSurfaces";
import { Button } from "../../primitives";
import { useOpenerRestore } from "../useDialogFocus";

const ROW_BUTTON = ".qz-import-answers button";

type RowProps = { problem: ImportProblem; answer: () => void; skip: () => void };

function Row({ problem: p, answer, skip }: RowProps) {
  const [reading, setReading] = useState(false);
  const readable = canReadAsText(p);
  const asText = async (): Promise<void> => {
    answer();
    setReading(true);
    try {
      await (await import("../../../lib/importAsText")).tryImportAsText(p);
    } finally {
      setReading(false);
    }
  };
  return (
    <li aria-label={p.name}>
      <p>{p.headline}</p>
      {p.note && (
        <p role="status" className="qz-import-note">
          {p.note}
        </p>
      )}
      <details>
        <summary>Details</summary>
        <code>{p.technical}</code>
      </details>
      <div className="qz-import-answers">
        {readable && (
          <Button size="sm" onClick={() => importProblemWithOptions(p)}>
            Import with options…
          </Button>
        )}
        {readable && p.file && (
          <Button size="sm" loading={reading} onClick={() => void asText()}>
            Try as text
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={skip}>
          Skip
        </Button>
      </div>
    </li>
  );
}

export default function ImportProblemsCard() {
  const problems = useImportSurfaces((s) => s.problems);
  const landed = useImportSurfaces((s) => s.landed);
  const n = problems.length;
  const ref = useRef<HTMLElement | null>(null);
  const cameFrom = useRef<HTMLElement | null>(null); // where focus was before the card
  const leave = useOpenerRestore(ref, true, cameFrom);
  // The rows Hide was pressed over: any row not among them opens the card again.
  const [hidden, setHidden] = useState<ImportProblem[]>([]);
  const collapsed = n > 0 && problems.every((p) => hidden.includes(p));
  const answered = useRef<{ key: string; at: number } | null>(null);
  const shown = useRef(false);

  const focused = (): Element | null => {
    const doc = ownerDoc(ref.current);
    return doc.activeElement === doc.body ? null : doc.activeElement;
  };

  useEffect(() => {
    if (n > 0 && !shown.current && !focused()) ref.current?.querySelector<HTMLElement>(ROW_BUTTON)?.focus();
    shown.current = n > 0;
  }, [n]);

  useLayoutEffect(() => {
    const was = answered.current;
    if (!was || problems.some((p) => p.key === was.key)) return;
    answered.current = null;
    const at = focused();
    if (at && !ref.current?.contains(at)) return; // the user has moved on
    const rows = ref.current?.querySelectorAll("li");
    rows?.[Math.min(was.at, rows.length - 1)]?.querySelector<HTMLElement>(ROW_BUTTON)?.focus();
  }, [problems]);

  const toggle = (): void => setHidden(collapsed ? [] : problems);
  useEscapeSurface(
    "window",
    () => {
      const at = focused();
      if (at && !ref.current?.contains(at)) return false;
      if (at) ref.current?.querySelector<HTMLElement>(".qz-import-head button")?.focus();
      setHidden(problems);
      return true;
    },
    !collapsed,
  );

  return (
    <section
      ref={ref}
      className={collapsed ? "qz-import-problems qz-import-collapsed" : "qz-import-problems"}
      aria-label="Import problems"
      onFocus={(e) => {
        const from = e.relatedTarget as HTMLElement | null;
        if (from && !e.currentTarget.contains(from)) cameFrom.current = from;
      }}
    >
      <div className="qz-import-head">
        <h2 role="alert">{n === 1 ? "1 file couldn't be imported" : `${n} files couldn't be imported`}</h2>
        <Button size="sm" variant="ghost" aria-expanded={!collapsed} onClick={toggle}>
          {collapsed ? "Show" : "Hide"}
        </Button>
      </div>
      {!collapsed && (
        <>
          {landed && <p className="qz-import-landed">{landed}</p>}
          <ul>
            {problems.map((p, at) => (
              <Row
                key={p.key}
                problem={p}
                answer={() => (answered.current = { key: p.key, at })}
                skip={() => {
                  answered.current = { key: p.key, at };
                  if (n === 1) leave(); // the card goes with it
                  skipImportProblem(p.key);
                }}
              />
            ))}
          </ul>
          <div className="qz-import-answers qz-import-all">
            <Button size="sm" variant="ghost" onClick={copyImportDetails}>
              Copy details
            </Button>
            {n > 1 && (
              <Button
                size="sm"
                onClick={() => {
                  leave();
                  skipAllImportProblems();
                }}
              >
                Skip all
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
