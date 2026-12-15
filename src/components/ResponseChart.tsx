"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";

import { formatTime } from "@/lib/format";
import type { Bucket } from "@/lib/monitor-ranges";
import { useHydrated } from "@/lib/use-hydrated";
import classes from "./ResponseChart.module.css";

// The big version of the Trace signature: average response time per bucket,
// drawn like an oscilloscope. Where the monitor gave no answer at all, the
// line drops to the floor and turns red (the flatline). Under it, a status
// strip shows the worst result in each bucket: amber = slow, red = down.
//
// Plain SVG, no chart library. The SVG is stretched to the panel's width
// (preserveAspectRatio="none"), and lines use vector-effect="non-scaling-stroke"
// so the stretching doesn't thicken them. Text lives in HTML on top, where
// stretching can't distort it.

const VW = 1000; // viewBox width: x positions are 0..1000, whatever the real width
const H = 200;
const TOP = 10;
const FLOOR = H - 2; // the flatline level

type Kind = "ok" | "down" | "gap";
const kindOf = (b: Bucket): Kind => (b.n === 0 ? "gap" : b.avg === null ? "down" : "ok");

export function ResponseChart({
  buckets,
  bucketMs,
  thresholdMs,
  rangeLabel,
}: {
  buckets: Bucket[];
  bucketMs: number;
  thresholdMs: number;
  rangeLabel: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const local = useHydrated();
  const tableId = useId();
  const n = buckets.length;

  // ---- y scale: 0 at the bottom, a "nice" round number at the top ----
  const values = buckets.map((b) => b.avg).filter((v): v is number => v !== null);
  const peak = values.length ? Math.max(...values) : 0;
  // Show the "slow" threshold only if it's near the data; otherwise it would
  // squash a 200 ms line into the bottom of the chart.
  const showThreshold = thresholdMs <= Math.max(peak, 1) * 1.6;
  const top = Math.max(peak, showThreshold ? thresholdMs : 0, 100); // at least 100 ms tall
  const step = niceStep(top / 3); // ~3 gridlines
  const yMax = step * Math.ceil((top * 1.1) / step); // 10% headroom, rounded up to a step
  const ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);

  const x = (i: number) => ((i + 0.5) / n) * VW; // center of bucket i
  const y = (v: number) => TOP + (1 - v / yMax) * (FLOOR - TOP);
  const pct = (v: number) => `${(y(v) / H) * 100}%`;

  // ---- split the line into runs: healthy stretches, outages, gaps ----
  const lines: string[] = [];
  const flats: string[] = [];
  const pointAt = (i: number) => {
    const b = buckets[i];
    return `${x(i).toFixed(1)},${(b.avg === null ? FLOOR : y(b.avg)).toFixed(1)}`;
  };
  for (let i = 0; i < n; i++) {
    const kind = kindOf(buckets[i]);
    if (kind === "gap") continue;
    const start = i;
    while (i + 1 < n && kindOf(buckets[i + 1]) === kind) i++;
    const coords: string[] = [];
    if (kind === "down") {
      // Include the drop into the outage and the climb out of it.
      if (start > 0 && kindOf(buckets[start - 1]) === "ok") coords.push(pointAt(start - 1));
      for (let j = start; j <= i; j++) coords.push(pointAt(j));
      if (i + 1 < n && kindOf(buckets[i + 1]) === "ok") coords.push(pointAt(i + 1));
    } else {
      for (let j = start; j <= i; j++) coords.push(pointAt(j));
    }
    // A lone point can't make a line: draw it as a short flat dash.
    if (coords.length === 1) {
      const [px, py] = coords[0].split(",").map(Number);
      const half = (VW / n) * 0.35;
      coords.splice(0, 1, `${px - half},${py}`, `${px + half},${py}`);
    }
    (kind === "down" ? flats : lines).push(coords.join(" "));
  }

  const lastWithData = buckets.findLastIndex((b) => b.n > 0);
  const beam = lastWithData >= 0 ? buckets[lastWithData] : null;

  // ---- hover / keyboard: pick the bucket under the pointer ----
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - rect.left) / rect.width) * n);
    setActive(Math.min(n - 1, Math.max(0, i)));
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = {
      ArrowLeft: (active ?? n) - 1,
      ArrowRight: (active ?? -1) + 1,
      Home: 0,
      End: n - 1,
    };
    if (!(e.key in moves)) return;
    e.preventDefault();
    setActive(Math.min(n - 1, Math.max(0, moves[e.key])));
  }

  const hovered = active === null ? null : buckets[active];
  const span = n * bucketMs;
  const startT = buckets[0]?.t ?? 0;
  // 24 hours: a label every 4 hours ("16:00"). 7 / 30 days: dates ("12 Dec").
  const multiDay = span > DAY;
  const xTicks = timeTicks(startT, span, local);

  return (
    <figure className={classes.figure}>
      <div
        className={classes.stage}
        tabIndex={0}
        role="group"
        aria-label={`Response time over the last ${rangeLabel}. Use the arrow keys to read each period.`}
        aria-describedby={tableId}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        onFocus={() => setActive(lastWithData >= 0 ? lastWithData : n - 1)}
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
      >
        <div className={classes.plot}>
          <svg
            className={classes.svg}
            viewBox={`0 0 ${VW} ${H}`}
            preserveAspectRatio="none"
            aria-hidden
          >
            {ticks.map((v) => (
              <line key={v} x1={0} x2={VW} y1={y(v)} y2={y(v)} className={classes.grid} />
            ))}
            {showThreshold && (
              <line
                x1={0}
                x2={VW}
                y1={y(thresholdMs)}
                y2={y(thresholdMs)}
                className={classes.threshold}
              />
            )}
            {lines.map((p, i) => (
              <polyline key={`l${i}`} points={p} className={classes.line} />
            ))}
            {flats.map((p, i) => (
              <polyline key={`f${i}`} points={p} className={classes.flat} />
            ))}
          </svg>

          {/* y-axis readouts sit on their gridlines, inside the plot */}
          {ticks.slice(1).map((v) => (
            <span key={v} className={classes.yLabel} style={{ top: pct(v) }}>
              {v >= 1000 ? `${v / 1000}s` : `${v} ms`}
            </span>
          ))}
          {showThreshold && (
            <span className={classes.thresholdLabel} style={{ top: pct(thresholdMs) }}>
              slow · {thresholdMs} ms
            </span>
          )}

          {/* the beam: where the trace is now */}
          {beam && (
            <span
              className={classes.beam}
              data-down={beam.avg === null || undefined}
              style={{
                left: `${(x(lastWithData) / VW) * 100}%`,
                top: beam.avg === null ? `${(FLOOR / H) * 100}%` : pct(beam.avg),
              }}
            />
          )}

          {active !== null && (
            <span className={classes.crosshair} style={{ left: `${(x(active) / VW) * 100}%` }} />
          )}
        </div>

        {/* status strip: the worst result in each bucket */}
        {/* With many cells (7d = 168), gaps would turn into stripes: join them. */}
        <div className={classes.strip} data-dense={n > 120 || undefined} aria-hidden>
          {buckets.map((b, i) => (
            <span
              key={b.t}
              className={classes.cell}
              data-status={b.n === 0 ? "nodata" : b.down ? "down" : b.degraded ? "degraded" : "up"}
              data-active={i === active || undefined}
            />
          ))}
        </div>

        {hovered && active !== null && (
          <div
            className={classes.tooltip}
            data-side={active > n / 2 ? "left" : "right"}
            style={{ left: `${(x(active) / VW) * 100}%` }}
            aria-live="polite"
          >
            <div className={classes.tipTime}>
              {formatTime(hovered.t, { local })} – {formatTime(hovered.t + bucketMs, { local, date: false })}
            </div>
            {hovered.n === 0 ? (
              <div className={classes.tipMuted}>No checks</div>
            ) : (
              <>
                <TipRow label="avg" value={hovered.avg === null ? "no answer" : `${hovered.avg} ms`} />
                <TipRow label="p95" value={hovered.p95 === null ? "—" : `${hovered.p95} ms`} />
                <TipRow label="checks" value={String(hovered.n)} />
                {hovered.degraded > 0 && <TipRow label="slow" value={String(hovered.degraded)} tone="warn" />}
                {hovered.down > 0 && <TipRow label="down" value={String(hovered.down)} tone="down" />}
              </>
            )}
          </div>
        )}
      </div>

      <div className={classes.xAxis} aria-hidden>
        {xTicks.map((t) => (
          <span key={t} style={{ left: `${((t - startT) / span) * 100}%` }}>
            {formatTime(t, { local, date: multiDay, time: !multiDay }).replace(" UTC", "")}
          </span>
        ))}
      </div>

      {/* The same numbers as a table: readable without hovering, and by screen readers. */}
      <details className={classes.tableToggle}>
        <summary>View as table</summary>
        <div className={classes.tableWrap}>
          <table id={tableId} className={classes.table}>
            <caption className="sr-only">Response time per period, last {rangeLabel}</caption>
            <thead>
              <tr>
                <th>Period starting</th>
                <th>Avg</th>
                <th>p95</th>
                <th>Checks</th>
                <th>Slow</th>
                <th>Down</th>
              </tr>
            </thead>
            <tbody>
              {buckets
                .filter((b) => b.n > 0)
                .reverse()
                .map((b) => (
                  <tr key={b.t}>
                    <td>{formatTime(b.t, { local })}</td>
                    <td>{b.avg ?? "—"}</td>
                    <td>{b.p95 ?? "—"}</td>
                    <td>{b.n}</td>
                    <td>{b.degraded}</td>
                    <td>{b.down}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function TipRow({ label, value, tone }: { label: string; value: string; tone?: "warn" | "down" }) {
  return (
    <div className={classes.tipRow}>
      <span className={classes.tipValue} data-tone={tone}>
        {value}
      </span>
      <span className={classes.tipLabel}>{label}</span>
    </div>
  );
}

// 1, 2, 2.5 or 5 times a power of ten: steps people read easily (250 ms, 500 ms, 1s).
function niceStep(raw: number) {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// x-axis labels on round times in the viewer's timezone: every 4 hours for
// 24h, every midnight for 7d, every 5th day for 30d. Walks the range hour by
// hour (at most 720 steps) and keeps the hours that land on a boundary.
function timeTicks(start: number, span: number, local: boolean) {
  const stepHours = span <= DAY ? 4 : span <= 7 * DAY ? 24 : 5 * 24;
  const hourOf = (d: Date) => (local ? d.getHours() : d.getUTCHours());
  const dayOf = (d: Date) => (local ? d.getDate() : d.getUTCDate());

  const d = new Date(start);
  if (local) d.setMinutes(0, 0, 0);
  else d.setUTCMinutes(0, 0, 0);

  const ticks: number[] = [];
  for (; d.getTime() < start + span; d.setTime(d.getTime() + HOUR)) {
    const t = d.getTime();
    // Keep labels off the very edges, where they'd be cut in half.
    if (t < start + span * 0.03 || t > start + span * 0.97) continue;
    const onBoundary =
      stepHours < 24
        ? hourOf(d) % stepHours === 0
        : hourOf(d) === 0 && (stepHours === 24 || (dayOf(d) - 1) % 5 === 0);
    if (onBoundary) ticks.push(t);
  }
  return ticks;
}
