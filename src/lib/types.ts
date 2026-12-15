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

export const HISTORY_DAYS = 45;
export const LATENCY_POINTS = 32;
