import { IconPlus } from "@tabler/icons-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ButtonLink } from "@/components/ButtonLink";
import { MonitorActions } from "@/components/MonitorActions";
import { StatusDot } from "@/components/StatusDot";
import { formatAgo } from "@/lib/format";
import { getDashboardMonitors } from "@/lib/queries/dashboard";
import type { MonitorStatus } from "@/lib/types";
import { MAX_MONITORS_PER_USER } from "@/lib/validation/monitor-options";
import board from "../page.module.css"; // reuse the Overview's table styles
import classes from "./monitors.module.css";

export const metadata = { title: "Monitors · StatusCraft" };

const STATE_LABEL: Record<MonitorStatus, string> = {
  down: "Down",
  degraded: "Degraded",
  up: "Operational",
  paused: "Paused",
  pending: "Pending",
};

function formatInterval(seconds: number) {
  return seconds < 60 ? `every ${seconds}s` : `every ${seconds / 60}m`;
}

export default function MonitorsPage() {
  return (
    <div className={board.page}>
      <Suspense fallback={<div className={`${board.tableWrap} ${board.skeletonBoard}`} />}>
        <MonitorList />
      </Suspense>
    </div>
  );
}

async function MonitorList() {
  await connection();
  const { monitors, asOf } = await getDashboardMonitors();
  const atLimit = monitors.length >= MAX_MONITORS_PER_USER;

  return (
    <>
      <header className={classes.head}>
        <div>
          <div className={board.eyebrow}>
            {monitors.length} of {MAX_MONITORS_PER_USER} used
          </div>
          <h1 className={classes.title}>Monitors</h1>
        </div>
        {monitors.length > 0 && (
          <ButtonLink
            href="/dashboard/monitors/new"
            leftSection={<IconPlus size={15} stroke={2} />}
            disabled={atLimit}
          >
            New monitor
          </ButtonLink>
        )}
      </header>

      <div className={board.tableWrap}>
        {monitors.length === 0 ? (
          <div className={classes.empty}>
            <div className={classes.emptyTitle}>No monitors yet</div>
            <p className={classes.emptyText}>
              Add a website or API endpoint, and StatusCraft starts checking it right away.
            </p>
            <ButtonLink
              href="/dashboard/monitors/new"
              leftSection={<IconPlus size={15} stroke={2} />}
            >
              Add your first monitor
            </ButtonLink>
          </div>
        ) : (
          <table className={board.table} style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th>Monitor</th>
                <th>Frequency</th>
                <th>State</th>
                <th className={board.num}>Last check</th>
                <th className={classes.actionsCell}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {monitors.map((m) => (
                <tr key={m.id} className={board.row} data-status={m.status}>
                  <td>
                    <div className={board.monitor}>
                      <StatusDot status={m.status} />
                      <div>
                        <Link
                          href={`/dashboard/monitors/${m.id}/edit`}
                          className={classes.nameLink}
                        >
                          <span className={board.name}>{m.name}</span>
                        </Link>
                        <div className={board.url}>{m.url}</div>
                      </div>
                    </div>
                  </td>
                  <td className={classes.frequency}>{formatInterval(m.intervalSeconds)}</td>
                  <td>
                    <span className={board.state} data-status={m.status}>
                      {STATE_LABEL[m.status]}
                    </span>
                  </td>
                  <td className={`${board.num} ${board.muted}`}>
                    {m.lastCheckedAt ? formatAgo(m.lastCheckedAt, asOf) : "never"}
                  </td>
                  <td className={classes.actionsCell}>
                    <MonitorActions id={m.id} name={m.name} paused={m.status === "paused"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
