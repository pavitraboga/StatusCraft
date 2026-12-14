import type { MonitorStatus } from "@/lib/mock-data";
import classes from "./Trace.module.css";

const W = 132;
const H = 32;
const PAD = 3;

// The product's signature: an oscilloscope-style trace of recent response
// times. When a monitor stops answering, the trace drops and FLATLINES in red.
// Plain SVG, no chart library: it's just a polyline we compute ourselves.
export function Trace({ points, status }: { points: (number | null)[]; status: MonitorStatus }) {
  const values = points.filter((p): p is number => p !== null);
  if (values.length === 0) return null;

  const max = Math.max(...values) * 1.15;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => H - PAD - (v / max) * (H - PAD * 2);

  // Everything up to the first missing reading is the "live" part of the trace.
  const firstGap = points.findIndex((p) => p === null);
  const liveEnd = firstGap === -1 ? points.length : firstGap;
  const live = points
    .slice(0, liveEnd)
    .map((v, i) => `${x(i).toFixed(1)},${y(v as number).toFixed(1)}`)
    .join(" ");

  const lastX = x(liveEnd - 1);
  const lastY = y(points[liveEnd - 1] as number);
  const baseline = H - PAD;
  // Drop to the baseline, then run flat to the right edge.
  const flatline =
    firstGap === -1 ? null : `${lastX},${lastY} ${x(liveEnd)},${baseline} ${W},${baseline}`;

  return (
    <svg
      className={classes.trace}
      data-status={status}
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      aria-hidden
    >
      {/* graticule: the faint grid on an oscilloscope screen */}
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} className={classes.grid} />
      ))}
      <polyline points={live} className={classes.line} />
      {flatline && <polyline points={flatline} className={classes.flat} />}
      {/* the "beam": where the trace is right now */}
      <circle
        cx={flatline ? W - 2 : lastX - 2}
        cy={flatline ? baseline : lastY}
        r={2.25}
        className={classes.beam}
      />
    </svg>
  );
}
