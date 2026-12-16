// Shapes the UI works with. Database rows (src/db/schema.ts) get turned into
// these by src/lib/queries/dashboard.ts, so components never touch SQL.

// "pending" = the monitor exists but hasn't been checked yet.
export type MonitorStatus = "up" | "degraded" | "down" | "paused" | "pending";
export const STATE_LABEL: Record<MonitorStatus, string> = {
  down: "Down",
  degraded: "Degraded",
  up: "Operational",
  paused: "Paused",
  pending: "Pending",
};

export type DayStatus ="up" | "degraded" | "down" | "nodata";

export interface MonitorView {
  id: string;
  name: string;
  url: string;
  status: MonitorStatus;
  responseTimeMs: number | null; // from the latest check
  uptime30d: number | null; // null = no checks in the last 30 days
  lastCheckedAt: Date | null;
  lastError: string | null;
  intervalSeconds: number;
  history: DayStatus[]; // one per day, oldest first, length HISTORY_DAYS
  latency: (number | null)[]; // recent checks, oldest first, null = no response
}

// ---- Public status pages (/s/<slug>) ----
// Only what a visitor may see: names and states. No URLs, no error
// messages, no ids: those could reveal internal details of your systems.
// All times are numbers (ms), so the whole thing survives JSON in Redis.

export type OverallStatus = "up" | "degraded" | "partial" | "major" | "unknown";

export interface PublicStatusPage {
  title: string;
  description: string | null;
  generatedAt: number;
  overall: OverallStatus;
  monitors: {
    name: string;
    status: MonitorStatus;
    uptime: number | null; // % over PUBLIC_HISTORY_DAYS
    history: DayStatus[]; // one per day, oldest first
  }[];
  incidents: { monitorName: string; startedAt: number; resolvedAt: number | null }[];
}

export const PUBLIC_HISTORY_DAYS = 90;
export const PUBLIC_INCIDENT_DAYS = 14;

export const HISTORY_DAYS = 45;
export const LATENCY_POINTS = 32;
