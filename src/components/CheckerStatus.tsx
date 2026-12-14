import { connection } from "next/server";
import { getLastCheckTime } from "@/lib/queries/dashboard";
import { formatAgo } from "@/lib/format";
import { StatusDot } from "./StatusDot";
import classes from "./DashboardShell.module.css";

// If nothing has been checked for this long, the checker is probably not running.
const STALE_AFTER_MS = 5 * 60_000;

// Server Component that reads the database. The layout wraps it in
// <Suspense>, so the rest of the page doesn't wait for it.
export async function CheckerStatus() {
  // "Wait for a real request". Without this, Next.js would try to run the
  // query at BUILD time and bake the answer into static HTML.
  await connection();
  const { last, asOf } = await getLastCheckTime();
  const online = last !== null && asOf - last.getTime() < STALE_AFTER_MS;

  return (
    <>
      <div className={classes.footerStatus}>
        <StatusDot status={online ? "up" : "paused"} />
        {online ? "Checker online" : "Checker idle"}
      </div>
      <div className={classes.footerMeta}>
        {last ? `Last check ${formatAgo(last, asOf)}` : "No checks yet"}
      </div>
    </>
  );
}
