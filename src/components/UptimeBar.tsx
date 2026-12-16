"use client";
// Client Component because Tooltip clones its child element to attach hover
// handlers. That only works when the child is created on the client side.

import { Tooltip } from "@mantine/core";
import type { DayStatus } from "@/lib/types";
import classes from "./UptimeBar.module.css";

const LABELS: Record<DayStatus, string> = {
  up: "Operational",
  degraded: "Degraded performance",
  down: "Outage",
  nodata: "No data",
};

// The classic status-page strip: one small bar per day, oldest on the left.
export function UptimeBar({ history, className }: { history: DayStatus[]; className?: string }) {
  return (
    <div className={className ? `${classes.bar} ${className}` : classes.bar}>
      {history.map((day, i) => {
        const daysAgo = history.length - 1 - i;
        const when = daysAgo === 0 ? "Today" : `${daysAgo}d ago`;
        return (
          <Tooltip key={i} label={`${when} · ${LABELS[day]}`} withArrow openDelay={50}>
            <div className={classes.tick} data-status={day} />
          </Tooltip>
        );
      })}
    </div>
  );
}
