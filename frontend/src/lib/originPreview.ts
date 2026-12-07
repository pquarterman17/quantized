import type { OriginSavedPreview } from "./types";

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const MAX_BASE64_LENGTH = 14_000_000;

/** Safe browser source for a backend-validated saved Origin PNG. */
export function isOriginPreviewUsable(preview: OriginSavedPreview | undefined): preview is OriginSavedPreview {
  if (!preview) return false;
  if (preview.format !== "png" || preview.mime !== "image/png") return false;
  if (!Number.isInteger(preview.width) || preview.width < 1 || preview.width > 16_384) return false;
  if (!Number.isInteger(preview.height) || preview.height < 1 || preview.height > 16_384) return false;
  if (!SHA256.test(preview.sha256)) return false;
  return Boolean(preview.data && preview.data.length <= MAX_BASE64_LENGTH && BASE64.test(preview.data));
}

// The check scans up to 14 MB of base64 and the URL copies it, and a Library row asks on every render: a preview is
// never edited in place (the store replaces it), so the answer is kept per object.
const URL_OF = new WeakMap<OriginSavedPreview, string | null>();

export function originPreviewDataUrl(preview: OriginSavedPreview | undefined): string | null {
  if (!preview) return null;
  let url = URL_OF.get(preview);
  if (url === undefined) {
    url = isOriginPreviewUsable(preview) ? `data:image/png;base64,${preview.data}` : null;
    URL_OF.set(preview, url);
  }
  return url;
}
