// "12s ago", "4m ago", "3h ago", "2d ago"
export function formatAgo(date: Date, now: number) {
  const seconds = Math.max(0, Math.round((now - date.getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

// "45s", "4m", "1h 12m", "2d 3h": how long something lasted.
export function formatDuration(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d}d ${h % 24}h` : `${d}d`;
}

// Date/time text. `local` = the viewer's timezone (browser only);
// otherwise UTC, which is the same on every server.
export function formatTime(
  ms: number,
  { local, date = true, time = true }: { local: boolean; date?: boolean; time?: boolean },
) {
  const text = new Intl.DateTimeFormat("en-GB", {
    ...(date && { day: "numeric", month: "short" }),
    ...(time && { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    timeZone: local ? undefined : "UTC",
  }).format(ms);
  return local ? text : `${text} UTC`;
}

// ["2026-10-31", ..., "2026-12-14"]: UTC dates, oldest first.
export function lastNDays(n: number): string[] {
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: n }, (_, i) =>
    new Date(today - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}

export function median(values: number[]) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}
