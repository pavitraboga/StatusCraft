import Link from "next/link";

import { RANGES, RANGE_KEYS, type RangeKey } from "@/lib/monitor-ranges";
import classes from "./RangePicker.module.css";

// The time-range switch. Plain links (?range=7d), not client state: the URL
// is the state, so a range can be bookmarked or shared, and the page is
// rendered on the server with the right data. scroll={false} keeps your
// place on the page while switching.
export function RangePicker({ basePath, current }: { basePath: string; current: RangeKey }) {
  return (
    <nav className={classes.picker} aria-label="Time range">
      {RANGE_KEYS.map((key) => (
        <Link
          key={key}
          href={`${basePath}?range=${key}`}
          scroll={false}
          className={classes.option}
          aria-current={key === current ? "page" : undefined}
          title={`Last ${RANGES[key].label}`}
        >
          {key}
        </Link>
      ))}
    </nav>
  );
}
