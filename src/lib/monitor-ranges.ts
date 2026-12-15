// The time ranges on a monitor's page (?range=24h). Client-safe: the range
// picker and the chart both read this, and so does the server query.
//
// Each range is cut into fixed-size BUCKETS, and the chart draws one point
// per bucket. ~100 points is plenty for a chart; drawing every single check
// (43,000 for 30 days at one per minute) would be slow and unreadable.

const MIN = 60_000;
const HOUR = 60 * MIN;

export const RANGES = {
  "24h": { label: "24 hours", ms: 24 * HOUR, bucketMs: 15 * MIN },
  "7d": { label: "7 days", ms: 7 * 24 * HOUR, bucketMs: HOUR },
  "30d": { label: "30 days", ms: 30 * 24 * HOUR, bucketMs: 6 * HOUR },
} as const;

export type RangeKey = keyof typeof RANGES;
export const RANGE_KEYS = Object.keys(RANGES) as RangeKey[];
export const DEFAULT_RANGE: RangeKey = "24h";

// The URL is user input: anything unknown falls back to the default.
export function parseRange(value: unknown): RangeKey {
  return typeof value === "string" && value in RANGES ? (value as RangeKey) : DEFAULT_RANGE;
}

// One bucket of checks, as the chart receives it.
export interface Bucket {
  t: number; // bucket start, ms since epoch
  n: number; // checks in this bucket (0 = no data, e.g. no worker running)
  down: number;
  degraded: number;
  avg: number | null; // average response of checks that got an answer
  p95: number | null; // 95% of answered checks were at least this fast
}
