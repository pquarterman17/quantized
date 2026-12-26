// The half of `./api` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./api` re-exports it, so importers name that module.

import { readFileNames } from "./readFileNames";
import { postImport } from "./api/http";
import type { JobSubmitResponse } from "./jobs";
import type { DataStruct } from "./types";

/** Upload a file's bytes from the browser (file-picker / drag-drop) → DataStruct.
 *  `signal` — see importFile. Both remember the parsed dataset's handle.
 *  An Origin project (`.opj`/`.opju`) is imported as a backend job so a big one
 *  reports its stage (`lib/api/importJob.ts`); a quick one still answers inline. */
export async function uploadFile(
  file: File,
  signal?: AbortSignal,
  /** With a callback the upload goes through XHR for a byte fraction (lib/api/uploadProgress.ts);
   *  `stage` is the job's own text once the server is parsing. */
  onProgress?: (fraction: number, stage?: string) => void,
): Promise<DataStruct> {
  readFileNames.add(file.name.toLowerCase());
  const form = new FormData();
  form.append("file", file, file.name);
  const url = /\.opju?$/i.test(file.name) ? "/api/parsers/upload?as_job=true" : "/api/parsers/upload";
  const first = onProgress
    ? await (await import("./api/uploadProgress")).postImportWithProgress<DataStruct | JobSubmitResponse>(url, form, signal, onProgress)
    : await postImport<DataStruct | JobSubmitResponse>(url, { body: form, signal });
  if (!("job_id" in first)) return first;
  const { awaitImportJob } = await import("./api/importJob");
  return awaitImportJob<DataStruct>(first.job_id, signal, onProgress && ((stage) => onProgress(1, stage)));
}
