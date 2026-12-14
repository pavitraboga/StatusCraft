import { Fragment } from "react";

import { StatusDot } from "@/components/StatusDot";
import { Trace } from "@/components/Trace";
import { UptimeBar } from "@/components/UptimeBar";
import { HISTORY_DAYS, monitors, type Monitor, type MonitorStatus } from "@/lib/mock-data";
import classes from "./page.module.css";

// Server Component (no "use client"): runs on the server, sends only HTML.
// Plain HTML <table> for the data, because it's the right semantic element
// and we style it ourselves with the CSS module.

const STATE_LABEL: Record<MonitorStatus, string> = {
  down: "Down",
  degraded: "Degraded",
  up: "Operational",
  paused: "Paused",
};

const SLOW_MS = 800;

function formatAgo(seconds: number) {
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function median(values: number[]) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export default function DashboardPage() {
  const active = monitors.filter((m) => m.status !== "paused");
  const down = active.filter((m) => m.status === "down");
  const degraded = active.filter((m) => m.status === "degraded");
  const problems = [...down, ...degraded]; // most severe first
  const upCount = active.filter((m) => m.status === "up").length;

  // A down monitor gave no response, so it doesn't count toward response time.
  const responding = active.filter((m) => m.status !== "down" && m.responseTimeMs !== null);
  const medianMs = median(responding.map((m) => m.responseTimeMs as number));
  const avgUptime = active.reduce((sum, m) => sum + m.uptime30d, 0) / active.length;
  const lastCheck = Math.min(...active.map((m) => m.lastCheckedSecondsAgo));

  const overall: MonitorStatus = down.length ? "down" : degraded.length ? "degraded" : "up";

  // Group the board by severity: what needs you goes first.
  const groups: { label: string; items: Monitor[] }[] = [
    { label: "Needs attention", items: problems },
    { label: "Operational", items: active.filter((m) => m.status === "up") },
    { label: "Paused", items: monitors.filter((m) => m.status === "paused") },
  ].filter((g) => g.items.length > 0);

  return (
    <div className={classes.page}>
      {/* ---- Focal point: is anything broken, and what? ---- */}
      <header>
        <div className={classes.eyebrow}>Overview · last check {formatAgo(lastCheck)}</div>
        <h1 className={classes.headline}>
          <StatusDot status={overall} size="lg" />
          {problems.length === 0
            ? "All systems operational"
            : `${problems.length} monitor${problems.length > 1 ? "s need" : " needs"} attention`}
        </h1>
        <p className={classes.summary}>
          {problems.length === 0 ? (
            <>
              {active.length} monitors responding normally. Median response {medianMs} ms.
            </>
          ) : (
            problems.map((m, i) => (
              <Fragment key={m.id}>
                {i > 0 && " "}
                <strong>{m.name}</strong>{" "}
                {m.status === "down"
                  ? "is not responding."
                  : `is slow (${m.responseTimeMs} ms).`}
              </Fragment>
            ))
          )}
        </p>
      </header>

      {/* ---- Readout strip ---- */}
      <section className={classes.readouts} aria-label="Key metrics">
        <div className={classes.readout}>
          <div className={classes.readoutLabel}>Operational</div>
          <div className={classes.readoutValue}>
            {upCount}
            <small>/ {active.length}</small>
          </div>
          <div className={classes.readoutMeta}>
            {monitors.length - active.length} paused
          </div>
        </div>
        <div className={classes.readout}>
          <div className={classes.readoutLabel}>Open incidents</div>
          <div className={classes.readoutValue} data-tone={problems.length ? "down" : undefined}>
            {problems.length}
          </div>
          <div className={classes.readoutMeta}>
            {down.length} down · {degraded.length} degraded
          </div>
        </div>
        <div className={classes.readout}>
          <div className={classes.readoutLabel}>Median response</div>
          <div className={classes.readoutValue}>
            {medianMs}
            <small>ms</small>
          </div>
          <div className={classes.readoutMeta}>Across responding monitors</div>
        </div>
        <div className={classes.readout}>
          <div className={classes.readoutLabel}>Uptime · 30d</div>
          <div className={classes.readoutValue}>
            {avgUptime.toFixed(2)}
            <small>%</small>
          </div>
          <div className={classes.readoutMeta}>Average of active monitors</div>
        </div>
      </section>

      {/* ---- Monitor board ---- */}
      <section className={classes.board}>
        <div className={classes.boardHead}>
          <h2 className={classes.boardTitle}>Monitors</h2>
          <span className={classes.boardMeta}>Record · last {HISTORY_DAYS} days</span>
        </div>

        <div className={classes.tableWrap}>
          <table className={classes.table}>
            <thead>
              <tr>
                <th>Monitor</th>
                <th>State</th>
                <th>Response</th>
                <th>Record</th>
                <th className={classes.num}>Uptime</th>
                <th className={classes.num}>Checked</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <Fragment key={group.label}>
                  <tr className={classes.group}>
                    <td colSpan={6}>
                      {group.label}
                      <span className={classes.groupCount}>{group.items.length}</span>
                    </td>
                  </tr>
                  {group.items.map((m) => (
                    <tr key={m.id} className={classes.row} data-status={m.status}>
                      <td>
                        <div className={classes.monitor}>
                          <StatusDot status={m.status} />
                          <div>
                            <div className={classes.name}>{m.name}</div>
                            <div className={classes.url}>{m.url}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={classes.state} data-status={m.status}>
                          {STATE_LABEL[m.status]}
                        </span>
                      </td>
                      <td>
                        <div className={classes.response}>
                          <Trace points={m.latency} status={m.status} />
                          <span
                            className={classes.ms}
                            data-tone={
                              m.responseTimeMs && m.responseTimeMs > SLOW_MS ? "slow" : undefined
                            }
                          >
                            {m.status === "down" || m.responseTimeMs === null
                              ? "—"
                              : `${m.responseTimeMs} ms`}
                          </span>
                        </div>
                      </td>
                      <td>
                        <UptimeBar history={m.history} />
                      </td>
                      <td className={classes.num}>{m.uptime30d.toFixed(2)}%</td>
                      <td className={`${classes.num} ${classes.muted}`}>
                        {formatAgo(m.lastCheckedSecondsAgo)}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
