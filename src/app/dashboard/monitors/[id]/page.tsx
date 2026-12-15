import { IconPencil } from "@tabler/icons-react";
import Link from "next/link";
import { Suspense } from "react";

import { ButtonLink } from "@/components/ButtonLink";
import { LocalTime } from "@/components/LocalTime";
import { MonitorActions } from "@/components/MonitorActions";
import { RangePicker } from "@/components/RangePicker";
import { ResponseChart } from "@/components/ResponseChart";
import { StatusDot } from "@/components/StatusDot";
import { formatAgo, formatDuration } from "@/lib/format";
import { parseRange, RANGES } from "@/lib/monitor-ranges";
import { getMonitorDetail, type MonitorDetail } from "@/lib/queries/monitor-detail";
import { STATE_LABEL, type MonitorStatus } from "@/lib/types";
import board from "../../page.module.css";
import classes from "./detail.module.css";

export const metadata = { title: "Monitor · StatusCraft" };

// /dashboard/monitors/<id>?range=7d
// Both params and searchParams are request-time data (Promises), so they
// are read inside <Suspense>; the skeleton shows until the data is ready.
export default function MonitorPage({ params, searchParams }: PageProps<"/dashboard/monitors/[id]">) {
  return (
    <div className={board.page}>
      <Suspense fallback={<DetailSkeleton />}>
        <Detail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Detail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const rangeKey = parseRange(query.range);
  const range = RANGES[rangeKey];
  const d = await getMonitorDetail(id, rangeKey); // 404s unless it's yours
  const { monitor, summary, asOf } = d;

  const latest = d.latest[0];
  const status: MonitorStatus = monitor.isPaused ? "paused" : (latest?.result ?? "pending");
  const openIncident = d.incidents.find((i) => i.resolvedAt === null);
  const basePath = `/dashboard/monitors/${monitor.id}`;

  return (
    <>
      {/* ---- Focal point: what state is this monitor in, and since when? ---- */}
      <header className={classes.head}>
        <div className={classes.headMain}>
          <div className={board.eyebrow}>
            <Link href="/dashboard/monitors" className={classes.crumb}>
              Monitors
            </Link>
            <span className={classes.crumbSep}>/</span>
            <span className={classes.crumbUrl}>{monitor.url}</span>
          </div>
          <h1 className={board.headline}>
            <StatusDot status={status} size="lg" />
            {monitor.name}
          </h1>
          <p className={classes.status} data-status={status}>
            <StatusSentence d={d} status={status} openSince={openIncident?.startedAt} />
          </p>
          <p className={classes.meta}>
            {latest ? `checked ${formatAgo(latest.checkedAt, asOf)}` : "never checked"} · every{" "}
            {formatInterval(monitor.intervalSeconds)} · slow above {monitor.degradedThresholdMs} ms ·
            timeout {monitor.timeoutMs / 1000}s
          </p>
        </div>
        <div className={classes.headActions}>
          <ButtonLink
            href={`${basePath}/edit`}
            variant="default"
            leftSection={<IconPencil size={15} stroke={1.75} />}
          >
            Edit
          </ButtonLink>
          <MonitorActions id={monitor.id} name={monitor.name} paused={monitor.isPaused} onOwnPage />
        </div>
      </header>

      {/* ---- One filter row: scopes everything below it ---- */}
      <div className={classes.filterRow}>
        <RangePicker basePath={basePath} current={rangeKey} />
        <span className={board.boardMeta}>Last {range.label}</span>
      </div>

      <section className={board.readouts} aria-label={`Last ${range.label}`}>
        <Readout
          label="Uptime"
          meta={
            summary.checks
              ? `${summary.failed} failed of ${summary.checks} checks`
              : "No checks in this range"
          }
          tone={summary.uptime !== null && summary.uptime < 99 ? "down" : undefined}
        >
          {summary.uptime === null ? "—" : formatPercent(summary.uptime)}
          {summary.uptime !== null && <small>%</small>}
        </Readout>
        <Readout
          label="Avg response"
          meta={summary.p95Ms === null ? "Answered checks only" : `95% under ${summary.p95Ms} ms`}
        >
          {summary.avgMs ?? "—"}
          {summary.avgMs !== null && <small>ms</small>}
        </Readout>
        <Readout
          label="Incidents"
          meta={
            (openIncident ? "1 ongoing · " : "") +
            (summary.downtimeMs ? `${formatDuration(summary.downtimeMs)} downtime` : "No downtime")
          }
          tone={openIncident ? "down" : undefined}
        >
          {d.incidents.length}
        </Readout>
        <Readout
          label="Last check"
          meta={
            latest
              ? latest.statusCode
                ? `HTTP ${latest.statusCode}`
                : (latest.error ?? "No response")
              : "Not checked yet"
          }
          tone={latest?.result === "down" ? "down" : undefined}
        >
          {latest?.responseTimeMs != null && latest.result !== "down" ? (
            <>
              {latest.responseTimeMs}
              <small>ms</small>
            </>
          ) : latest ? (
            STATE_LABEL[latest.result]
          ) : (
            "—"
          )}
        </Readout>
      </section>

      {/* ---- Response time ---- */}
      <section className={classes.section}>
        <div className={board.boardHead}>
          <h2 className={board.boardTitle}>Response time</h2>
          <span className={board.boardMeta}>Average per {formatDuration(d.bucketMs)}</span>
        </div>
        <div className={classes.panel}>
          {summary.checks === 0 ? (
            <EmptyPanel>
              No checks in the last {range.label}. Is the worker running? Start it with{" "}
              <code>npm run worker</code>.
            </EmptyPanel>
          ) : (
            <ResponseChart
              buckets={d.buckets}
              bucketMs={d.bucketMs}
              thresholdMs={monitor.degradedThresholdMs}
              rangeLabel={range.label}
            />
          )}
        </div>
      </section>

      {/* ---- Incidents ---- */}
      <section className={classes.section}>
        <div className={board.boardHead}>
          <h2 className={board.boardTitle}>Incidents</h2>
          <span className={board.boardMeta}>Outages · last {range.label}</span>
        </div>
        <div className={board.tableWrap}>
          {d.incidents.length === 0 ? (
            <EmptyPanel>No outages in the last {range.label}.</EmptyPanel>
          ) : (
            <table className={board.table} style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Started</th>
                  <th className={board.num}>Duration</th>
                  <th>Cause</th>
                </tr>
              </thead>
              <tbody>
                {d.incidents.map((i) => {
                  const ongoing = i.resolvedAt === null;
                  return (
                    <tr key={i.id} className={board.row} data-status={ongoing ? "down" : undefined}>
                      <td>
                        <span className={board.state} data-status={ongoing ? "down" : "up"}>
                          {ongoing ? "Ongoing" : "Resolved"}
                        </span>
                      </td>
                      <td className={classes.mono}>
                        <LocalTime ms={i.startedAt.getTime()} />
                      </td>
                      <td className={`${board.num} ${classes.mono}`}>
                        {formatDuration((i.resolvedAt?.getTime() ?? asOf) - i.startedAt.getTime())}
                        {ongoing && " so far"}
                      </td>
                      <td className={classes.cause}>{i.cause}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* ---- Latest checks: the raw log ---- */}
      <section className={classes.section}>
        <div className={board.boardHead}>
          <h2 className={board.boardTitle}>Latest checks</h2>
          <span className={board.boardMeta}>Newest {d.latest.length}</span>
        </div>
        <div className={board.tableWrap}>
          {d.latest.length === 0 ? (
            <EmptyPanel>No checks yet.</EmptyPanel>
          ) : (
            <table className={board.table} style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Result</th>
                  <th className={board.num}>HTTP</th>
                  <th className={board.num}>Response</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {d.latest.map((c) => (
                  <tr key={c.id} className={classes.checkRow}>
                    <td className={classes.mono}>
                      <LocalTime ms={c.checkedAt.getTime()} />
                    </td>
                    <td>
                      <span className={board.state} data-status={c.result}>
                        {STATE_LABEL[c.result]}
                      </span>
                    </td>
                    <td className={`${board.num} ${classes.mono}`}>{c.statusCode ?? "—"}</td>
                    <td className={`${board.num} ${classes.mono}`}>
                      {c.responseTimeMs === null ? "—" : `${c.responseTimeMs} ms`}
                    </td>
                    <td className={classes.cause}>{c.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}

function StatusSentence({
  d,
  status,
  openSince,
}: {
  d: MonitorDetail;
  status: MonitorStatus;
  openSince?: Date;
}) {
  const latest = d.latest[0];
  switch (status) {
    case "down":
      return (
        <>
          <strong>Down{openSince ? ` for ${formatDuration(d.asOf - openSince.getTime())}` : ""}</strong>
          {latest?.error ? ` · ${latest.error}` : ""}
        </>
      );
    case "degraded":
      return (
        <>
          <strong>Responding slowly</strong> · {latest?.responseTimeMs} ms on the last check
        </>
      );
    case "up":
      return (
        <>
          <strong>Operational</strong> · {latest?.responseTimeMs} ms on the last check
        </>
      );
    case "paused":
      return (
        <>
          <strong>Paused</strong> · no checks run until you resume it
        </>
      );
    default:
      return (
        <>
          <strong>Waiting for the first check</strong>
        </>
      );
  }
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
    <div className={board.readout}>
      <div className={board.readoutLabel}>{label}</div>
      <div className={board.readoutValue} data-tone={tone}>
        {children}
      </div>
      <div className={board.readoutMeta}>{meta}</div>
    </div>
  );
}

function EmptyPanel({ children }: { children: React.ReactNode }) {
  return <p className={classes.empty}>{children}</p>;
}

// 100 -> "100", 99.95 -> "99.95", 99.999 -> "99.99" (never round UP to 100).
function formatPercent(v: number) {
  if (v === 100) return "100";
  return (Math.floor(v * 100) / 100).toFixed(2);
}

function formatInterval(seconds: number) {
  return seconds < 60 ? `${seconds}s` : `${seconds / 60}m`;
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading monitor">
      <div className={board.eyebrow}>Monitors</div>
      <div className={`${board.skeleton} ${board.skeletonHeadline}`} />
      <div className={`${board.skeleton} ${board.skeletonLine}`} />
      <div className={`${board.readouts} ${board.skeletonPanel}`} style={{ marginTop: 84 }} />
      <div className={`${classes.panel} ${classes.chartSkeleton}`} />
    </div>
  );
}
