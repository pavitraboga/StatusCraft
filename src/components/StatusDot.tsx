import type { MonitorStatus } from "@/lib/mock-data";
import classes from "./StatusDot.module.css";

export function StatusDot({ status, size = "sm" }: { status: MonitorStatus; size?: "sm" | "lg" }) {
  // role="img" + aria-label so screen readers announce the status,
  // since the color alone carries the meaning.
  return (
    <span
      className={classes.dot}
      data-status={status}
      data-size={size}
      role="img"
      aria-label={`Status: ${status}`}
    />
  );
}
