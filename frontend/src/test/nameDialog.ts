import { onTestFinished } from "vitest";

import { useParamDialog } from "../store/paramDialog";

/** Answer the first Save's "name it" dialog; returns the titles asked. */
export function answerNameDialog(name?: string | null): string[] {
  const titles: string[] = [];
  const off = useParamDialog.subscribe((s) => {
    if (!s.title || !s.resolve) return;
    titles.push(s.title);
    const { resolve, fields, close } = s;
    close();
    resolve(name === null ? null : { name: name ?? String(fields[0]!.default) });
  });
  onTestFinished(off);
  return titles;
}
