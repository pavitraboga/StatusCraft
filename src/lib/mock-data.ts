// Temporary fake data so we can build the UI before the database exists.
// In milestone 2 these types move to our Postgres schema and this file is deleted.

export type MonitorStatus = "up" | "degraded" | "down" | "paused";
export type DayStatus = "up" | "degraded" | "down" | "nodata";

export interface Monitor {
  id: string;
  name: string;
  url: string;
  status: MonitorStatus;
  responseTimeMs: number | null; // null when the site is down or paused
  uptime30d: number; // percentage, e.g. 99.95
  lastCheckedSecondsAgo: number;
  intervalSeconds: number;
  history: DayStatus[]; // one entry per day, oldest first
  latency: (number | null)[]; // recent response times in ms, null = no response
}

export const HISTORY_DAYS = 45;
export const LATENCY_POINTS = 32;

// A seeded random generator: the same seed always gives the same numbers.
// We avoid Math.random() because the server and browser would render
// different bars, which React reports as a "hydration mismatch".
function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function makeHistory(seed: number, reliability: number, newDays = 0): DayStatus[] {
  const rand = seededRandom(seed);
  return Array.from({ length: HISTORY_DAYS }, (_, i) => {
    if (i < newDays) return "nodata"; // monitor didn't exist yet
    const r = rand();
    if (r > reliability + (1 - reliability) / 2) return "down";
    if (r > reliability) return "degraded";
    return "up";
  });
}

// Recent response times: noisy around a base value, with the occasional spike.
// Degraded monitors ramp up at the end; down monitors stop answering (null).
function makeLatency(seed: number, base: number, status: MonitorStatus) {
  const rand = seededRandom(seed * 7);
  return Array.from({ length: LATENCY_POINTS }, (_, i): number | null => {
    const fromEnd = LATENCY_POINTS - 1 - i;
    if (status === "down" && fromEnd < 5) return null;
    let value = base * (0.8 + rand() * 0.45);
    if (rand() > 0.92) value *= 1.8;
    if (status === "degraded") value *= fromEnd < 6 ? 1 - fromEnd * 0.1 : 0.35;
    return Math.round(value);
  });
}

const rawMonitors: Omit<Monitor, "latency">[] = [
  {
    id: "mon_1",
    name: "Marketing site",
    url: "https://acme.dev",
    status: "up",
    responseTimeMs: 182,
    uptime30d: 99.98,
    lastCheckedSecondsAgo: 12,
    intervalSeconds: 60,
    history: makeHistory(11, 0.97),
  },
  {
    id: "mon_2",
    name: "Public API",
    url: "https://api.acme.dev/health",
    status: "down",
    responseTimeMs: 94,
    uptime30d: 99.91,
    lastCheckedSecondsAgo: 4,
    intervalSeconds: 30,
    history: makeHistory(23, 0.93),
  },
  {
    id: "mon_3",
    name: "Auth service",
    url: "https://auth.acme.dev/ping",
    status: "degraded",
    responseTimeMs: 1240,
    uptime30d: 99.42,
    lastCheckedSecondsAgo: 27,
    intervalSeconds: 60,
    history: makeHistory(37, 0.85),
  },
  {
    id: "mon_4",
    name: "Payments webhook",
    url: "https://pay.acme.dev/webhook/health",
    status: "down",
    responseTimeMs: null,
    uptime30d: 97.6,
    lastCheckedSecondsAgo: 41,
    intervalSeconds: 60,
    history: makeHistory(41, 0.8),
  },
  {
    id: "mon_5",
    name: "CDN assets",
    url: "https://cdn.acme.dev/ok.txt",
    status: "up",
    responseTimeMs: 38,
    uptime30d: 100,
    lastCheckedSecondsAgo: 55,
    intervalSeconds: 300,
    history: makeHistory(53, 1, 12),
  },
  {
    id: "mon_6",
    name: "Docs",
    url: "https://docs.acme.dev",
    status: "paused",
    responseTimeMs: null,
    uptime30d: 99.7,
    lastCheckedSecondsAgo: 86400 * 3,
    intervalSeconds: 300,
    history: makeHistory(67, 0.95),
  },
];

export const monitors: Monitor[] = rawMonitors.map((m, i) => ({
  ...m,
  latency: makeLatency(i + 3, m.responseTimeMs ?? 300, m.status),
}));
