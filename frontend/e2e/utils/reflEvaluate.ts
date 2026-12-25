// The reflectometry workspace's live model: an edit is drawn when `POST /api/reflectivity/evaluate` answers (the request
// goes out a debounce after the edit, and takes as long as the server takes). A fixed wait is a guess at that; these wait
// for the answer to the request that carries the edit, and for the page to have rendered it.

import type { Page } from "@playwright/test";

import { framesPainted } from "./settle";

export interface SentParameter {
  name: string;
  value: number;
  vary: boolean;
}

/** Call BEFORE the edit; await the result after it. `carries` picks the request that holds the edit (default: the next one). */
export function evaluationDrawn(page: Page, carries: (parameters: SentParameter[]) => boolean = () => true): () => Promise<void> {
  const answered = page.waitForResponse((r) => {
    if (!r.url().endsWith("/api/reflectivity/evaluate") || r.request().method() !== "POST") return false;
    return carries((r.request().postDataJSON() as { parameters: SentParameter[] }).parameters);
  });
  answered.catch(() => undefined); // the edit may fail first; its error is the one to report
  return async () => {
    await (await answered).finished();
    await framesPainted(page);
  };
}
