// A report's stored `created` stamp is UTC (the backend writes ISO-8601 with +00:00; calc stays pure). On screen it
// reads as the user's own clock: date and local time, "2026-12-12 16:03". The stored value is never rewritten, and the
// report export files (tex/html/docx/pptx) do not print it, so there is no second header to keep consistent.

const pad = (n: number): string => String(n).padStart(2, "0");

/** `created` as local "YYYY-MM-DD HH:MM"; an unparseable stamp is shown as stored. */
export function formatReportCreated(created: string): string {
  const d = new Date(created);
  if (Number.isNaN(d.getTime())) return created;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
