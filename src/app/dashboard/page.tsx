import Link from "next/link";
import { connection } from "next/server";
import { Fragment, Suspense } from "react";

import { ButtonLink } from "@/components/ButtonLink";
import { StatusDot } from "@/components/StatusDot";
import { Trace } from "@/components/Trace";
import { UptimeBar } from "@/components/UptimeBar";
import { formatAgo, median } from "@/lib/format";
import { getDashboardMonitors } from "@/lib/queries/dashboard";
import { HISTORY_DAYS, STATE_LABEL, type MonitorStatus, type MonitorView } from "@/lib/types";
import list from "./monitors/monitors.module.css";
import classes from "./page.module.css";

// The page itself is instant: it renders a skeleton immediately, and the
// real content streams in when the database answers (that's <Suspense>).
// With cacheComponents enabled, Next.js REQUIRES uncached data like this
// to sit inside a Suspense boundary, and tells you at build time if not.
export default function DashboardPage() {
  return (
    <div className={classes.page}>
      <Suspense fallback={<OverviewSkeleton />}>
        <Overview />
      </Suspense>
    </div>
  );
}

const SLOW_MS = 800;

async function Overview() {
  await connection(); // fetch fresh data on every request, never at build time
  const { monitors, asOf: now } = await getDashboardMonitors();

  if (monitors.length === 0) {
    return (
      <header>
        <div className={classes.eyebrow}>Overview</div>
        <h1 className={classes.headline}>No monitors yet</h1>
        <p className={classes.summary}>
          Add a website or API endpoint, and StatusCraft starts checking it.
        </p>
        <ButtonLink href="/dashboard/monitors/new" mt="lg">
          Add your first monitor
        </ButtonLink>
      </header>
    );
  }

  const active = monitors.filter((m) => m.status !== "paused");
  const checked = active.filter((m) => m.status !== "pending");
  const down = active.filter((m) => m.status === "down");
  const degraded = active.filter((m) => m.status === "degraded");
  const problems = [...down, ...degraded]; // most severe first
  const upCount = active.filter((m) => m.status === "up").length;

  // A down monitor gave no response, so it doesn't count toward response time.
  const medianMs = median(
    checked
      .filter((m) => m.status !== "down" && m.responseTimeMs !== null)
      .map((m) => m.responseTimeMs as number),
  );
  const uptimes = active.map((m) => m.uptime30d).filter((u): u is number => u !== null);
  const avgUptime = uptimes.length ? uptimes.reduce((a, b) => a + b, 0) / uptimes.length : null;
  const lastCheck = checked
    .map((m) => m.lastCheckedAt)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0];

  const overall: MonitorStatus =
    checked.length === 0 ? "pending" : down.length ? "down" : degraded.length ? "degraded" : "up";

  const headline =
    checked.length === 0
      ? "Waiting for the first checks"
      : problems.length === 0
        ? "All systems operational"
        : `${problems.length} monitor${problems.length > 1 ? "s need" : " needs"} attention`;

  // Group the board by severity: what needs you goes first.
  const groups: { label: string; items: MonitorView[] }[] = [
    { label: "Needs attention", items: problems },
    { label: "Operational", items: active.filter((m) => m.status === "up") },
    { label: "Awaiting first check", items: active.filter((m) => m.status === "pending") },
    { label: "Paused", items: monitors.filter((m) => m.status === "paused") },
  ].filter((g) => g.items.length > 0);

  return (
    <>
      {/* ---- Focal point: is anything broken, and what? ---- */}
      <header>
        <div className={classes.eyebrow}>
          Overview · {lastCheck ? `last check ${formatAgo(lastCheck, now)}` : "no checks yet"}
        </div>
        <h1 className={classes.headline}>
          <StatusDot status={overall} size="lg" />
          {headline}
        </h1>
        <p className={classes.summary}>
          {problems.length === 0
            ? checked.length === 0
              ? "Start the checker with npm run worker, and results appear within a minute."
              : `${checked.length} monitor${checked.length > 1 ? "s" : ""} responding normally.`
            : problems.map((m, i) => (
                <Fragment key={m.id}>
                  {i > 0 && " "}
                  <strong>{m.name}</strong>{" "}
                  {m.status === "down"
                    ? `is down${m.lastError ? ` (${m.lastError})` : ""}.`
                    : `is slow (${m.responseTimeMs} ms).`}
                </Fragment>
              ))}
        </p>
      </header>

      {/* ---- Readout strip ---- */}
      <section className={classes.readouts} aria-label="Key metrics">
        <Readout label="Operational" meta={`${monitors.length - active.length} paused`}>
          {upCount}
          <small>/ {active.length}</small>
        </Readout>
        <Readout
          label="Needs attention"
          meta={`${down.length} down · ${degraded.length} degraded`}
          tone={problems.length ? "down" : undefined}
        >
          {problems.length}
        </Readout>
        <Readout label="Median response" meta="Across responding monitors">
          {medianMs ?? "—"}
          {medianMs !== null && <small>ms</small>}
        </Readout>
        <Readout label="Uptime · 30d" meta="Average of active monitors">
          {avgUptime === null ? "—" : avgUptime.toFixed(2)}
          {avgUptime !== null && <small>%</small>}
        </Readout>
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
                    <MonitorRow key={m.id} m={m} now={now} />
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Readout({
  label,
  meta,
  tone,
  children,
}: {
  label: string;
  meta: string;
  tone?: "down";
  children: React.ReactNode;
}) {
  return (
    <div className={classes.readout}>
      <div className={classes.readoutLabel}>{label}</div>
      <div className={classes.readoutValue} data-tone={tone}>
        {children}
      </div>
      <div className={classes.readoutMeta}>{meta}</div>
    </div>
  );
}

function MonitorRow({ m, now }: { m: MonitorView; now: number }) {
  const showMs = m.status !== "down" && m.responseTimeMs !== null;
  return (
    <tr className={classes.row} data-status={m.status}>
      <td>
        <div className={classes.monitor}>
          <StatusDot status={m.status} />
          <div>
            <Link href={`/dashboard/monitors/${m.id}`} className={list.nameLink}>
              <span className={classes.name}>{m.name}</span>
            </Link>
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
            data-tone={showMs && m.responseTimeMs! > SLOW_MS ? "slow" : undefined}
          >
            {showMs ? `${m.responseTimeMs} ms` : "—"}
          </span>
        </div>
      </td>
      <td>
        <UptimeBar history={m.history} />
      </td>
      <td className={classes.num}>{m.uptime30d === null ? "—" : `${m.uptime30d.toFixed(2)}%`}</td>
      <td className={`${classes.num} ${classes.muted}`}>
        {m.lastCheckedAt ? formatAgo(m.lastCheckedAt, now) : "never"}
      </td>
    </tr>
  );
}

// Same shape as the real page, so nothing jumps when the data arrives.
function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading overview">
      <div className={classes.eyebrow}>Overview</div>
      <div className={`${classes.skeleton} ${classes.skeletonHeadline}`} />
      <div className={`${classes.skeleton} ${classes.skeletonLine}`} />
      <div className={`${classes.readouts} ${classes.skeletonPanel}`} />
      <div className={`${classes.tableWrap} ${classes.skeletonBoard}`} />
    </div>
  );
}
