// The one card for every file that could not be imported (plan 6.4): what was
// wrong with which file, and the answers that apply to it. Not modal -- the app
// stays usable and the card stays until each file is answered or skipped.

import { useState } from "react";

import {
  canReadAsText,
  copyImportDetails,
  importProblemWithOptions,
  skipAllImportProblems,
  skipImportProblem,
} from "../../../lib/importProblems";
import { useImportSurfaces, type ImportProblem } from "../../../store/importSurfaces";
import { Button } from "../../primitives";

function Row({ problem: p }: { problem: ImportProblem }) {
  const [reading, setReading] = useState(false);
  const readable = canReadAsText(p);
  const asText = async (): Promise<void> => {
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
        <Button size="sm" variant="ghost" onClick={() => skipImportProblem(p.key)}>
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
  return (
    <section className="qz-import-problems" aria-label="Import problems">
      <h2 role="alert">{n === 1 ? "1 file couldn't be imported" : `${n} files couldn't be imported`}</h2>
      {landed && <p className="qz-import-landed">{landed}</p>}
      <ul>
        {problems.map((p) => (
          <Row key={p.key} problem={p} />
        ))}
      </ul>
      <div className="qz-import-answers qz-import-all">
        <Button size="sm" variant="ghost" onClick={copyImportDetails}>
          Copy details
        </Button>
        {n > 1 && (
          <Button size="sm" onClick={skipAllImportProblems}>
            Skip all
          </Button>
        )}
      </div>
    </section>
  );
}
