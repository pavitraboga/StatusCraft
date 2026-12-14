import type { MonitorStatus } from "@/lib/types";
import classes from "./Trace.module.css";

const W = 132;
const H = 32;
const PAD = 3;
const BASE = H - PAD; // the "flatline" level

// The product's signature: an oscilloscope-style trace of recent response
// times. Wherever the monitor didn't answer (null), the trace drops to the
// baseline and that stretch is drawn in red: a flatline.
// Plain SVG, no chart library: just coordinates we compute ourselves.
export function Trace({ points: raw, status }: { points: (number | null)[]; status: MonitorStatus }) {
  if (raw.length === 0) return <span className={classes.empty}>No data</span>;

  // A single check can't make a line, so draw it twice (a flat segment).
  const points = raw.length === 1 ? [raw[0], raw[0]] : raw;
  const n = points.length;

  const values = points.filter((p): p is number => p !== null);
  const max = values.length ? Math.max(...values) * 1.15 : 1;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (i: number) => {
    const v = points[i];
    return v === null ? BASE : H - PAD - (v / max) * (H - PAD * 2);
  };
  const pt = (i: number) => `${x(i).toFixed(1)},${y(i).toFixed(1)}`;

  // Find each run of missing readings, e.g. indexes 20..24, and draw it in red,
  // including the drop into it and the climb back out.
  const outages: string[] = [];
  for (let i = 0; i < n; i++) {
    if (points[i] !== null) continue;
    const start = i;
    while (i + 1 < n && points[i + 1] === null) i++;
    const end = i;
    const coords = [];
    if (start > 0) coords.push(pt(start - 1));
    for (let j = start; j <= end; j++) coords.push(pt(j));
    if (end < n - 1) coords.push(pt(end + 1));
    // A run of one point with no neighbours still needs two coordinates.
    if (coords.length === 1) coords.push(`${W},${BASE}`);
    outages.push(coords.join(" "));
  }

  const lastIsDown = points[n - 1] === null;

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
      <polyline points={points.map((_, i) => pt(i)).join(" ")} className={classes.line} />
      {outages.map((coords, i) => (
        <polyline key={i} points={coords} className={classes.flat} />
      ))}
      {/* the "beam": where the trace is right now */}
      <circle
        cx={W - 2}
        cy={y(n - 1)}
        r={2.25}
        className={classes.beam}
        data-down={lastIsDown || undefined}
      />
    </svg>
  );
}
