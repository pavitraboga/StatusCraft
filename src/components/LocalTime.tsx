"use client";

import { formatTime } from "@/lib/format";
import { useHydrated } from "@/lib/use-hydrated";

// A timestamp in the viewer's timezone. The server renders it in UTC (it
// can't know your timezone), and the browser swaps in local time on load.
export function LocalTime({ ms, date = true }: { ms: number; date?: boolean }) {
  const local = useHydrated();
  return (
    <time dateTime={new Date(ms).toISOString()}>{formatTime(ms, { local, date })}</time>
  );
}
