import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LocalTime } from "@/components/LocalTime";
import { StatusDot } from "@/components/StatusDot";
import { UptimeBar } from "@/components/UptimeBar";
import { Wordmark } from "@/components/Wordmark";
import { formatAgo, formatDuration } from "@/lib/format";
import { getStatusPageForRender } from "@/lib/queries/status-page-public";
import { requestTime } from "@/lib/request-time";
import {
  PUBLIC_HISTORY_DAYS,
  PUBLIC_INCIDENT_DAYS,
  type MonitorStatus,
  type OverallStatus,
} from "@/lib/types";
import classes from "./status.module.css";

// /s/<slug>: the PUBLIC status page. No login (src/proxy.ts only guards
// /dashboard). The data comes from Redis when it can (see
// status-page-public.ts), so a traffic spike doesn't reach Postgres.

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = await getStatusPageForRender(slug); // shared with the page via React cache()
  return { title: page ? `${page.title} · Status` : "Status page not found" };
}

export default function PublicStatusPage({ params }: PageProps<"/s/[slug]">) {
  return (
    <main className={classes.shell}>
      <Suspense fallback={<StatusSkeleton />}>
        <StatusContent params={params} />
      </Suspense>
      <footer className={classes.footer}>
        <Link href="/" className={classes.powered}>
          <span>Powered by</span>
          <Wordmark />
        </Link>
      </footer>
    </main>
  );
}

const OVERALL: Record<OverallStatus, { text: string; dot: MonitorStatus }> = {
  up: { text: "All systems operational", dot: "up" },
  degraded: { text: "Degraded performance", dot: "degraded" },
  partial: { text: "Partial outage", dot: "down" },
  major: { text: "Major outage", dot: "down" },
  unknown: { text: "No status yet", dot: "pending" },
};

const STATE: Record<MonitorStatus, string> = {
  up: "Operational",
  degraded: "Degraded performance",
  down: "Outage",
  paused: "Not monitored",
  pending: "No data yet",
};

async function StatusContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [page, now] = await Promise.all([getStatusPageForRender(slug), requestTime()]);
  if (!page) notFound();

  const overall = OVERALL[page.overall];
  const ongoing = page.incidents.filter((i) => i.resolvedAt === null);

  return (
    <>
      <header className={classes.head}>
        <h1 className={classes.title}>{page.title}</h1>
        {page.description && <p className={classes.description}>{page.description}</p>}
      </header>

      {/* ---- Focal point: is it working right now? ---- */}
      <section className={classes.banner} data-overall={page.overall} aria-live="polite">
        <div className={classes.bannerMain}>
          <StatusDot status={overall.dot} size="lg" />
          <span className={classes.bannerText}>{overall.text}</span>
        </div>
        <span className={classes.updated}>Updated {formatAgo(new Date(page.generatedAt), now)}</span>
      </section>

      {ongoing.length > 0 && (
        <p className={classes.ongoing}>
          {ongoing.map((i) => i.monitorName).join(", ")} {ongoing.length > 1 ? "are" : "is"} not
          responding. We&apos;re seeing it too, and this page updates on its own.
        </p>
      )}

      {/* ---- Each service, with its daily record ---- */}
      <section className={classes.section}>
        <div className={classes.sectionHead}>
          <h2 className={classes.sectionTitle}>Services</h2>
          <span className={classes.sectionMeta}>Last {PUBLIC_HISTORY_DAYS} days</span>
        </div>
        <div className={classes.panel}>
          {page.monitors.length === 0 ? (
            <p className={classes.empty}>No services on this page yet.</p>
          ) : (
            page.monitors.map((m, i) => (
              <div key={i} className={classes.service}>
                <div className={classes.serviceHead}>
                  <span className={classes.serviceName}>{m.name}</span>
                  <span className={classes.serviceState} data-status={m.status}>
                    {STATE[m.status]}
                  </span>
                </div>
                <UptimeBar history={m.history} className={classes.tape} />
                <div className={classes.serviceFoot}>
                  <span>
                    <span className={classes.wideOnly}>{PUBLIC_HISTORY_DAYS} days ago</span>
                    <span className={classes.narrowOnly}>30 days ago</span>
                  </span>
                  <span className={classes.uptime}>
                    {m.uptime === null
                      ? "No data"
                      : `${formatUptime(m.uptime)}% over ${PUBLIC_HISTORY_DAYS} days`}
                  </span>
                  <span>Today</span>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* ---- Recent outages ---- */}
      <section className={classes.section}>
        <div className={classes.sectionHead}>
          <h2 className={classes.sectionTitle}>Past incidents</h2>
          <span className={classes.sectionMeta}>Last {PUBLIC_INCIDENT_DAYS} days</span>
        </div>
        <div className={classes.panel}>
          {page.incidents.length === 0 ? (
            <p className={classes.empty}>No outages in the last {PUBLIC_INCIDENT_DAYS} days.</p>
          ) : (
            <ul className={classes.incidents}>
              {page.incidents.map((i, n) => {
                const open = i.resolvedAt === null;
                return (
                  <li key={n} className={classes.incident} data-open={open || undefined}>
                    <div>
                      <div className={classes.incidentTitle}>{i.monitorName} outage</div>
                      <div className={classes.incidentMeta}>
                        {open
                          ? `Ongoing · ${formatDuration(now - i.startedAt)} so far`
                          : `Resolved · lasted ${formatDuration(i.resolvedAt! - i.startedAt)}`}
                      </div>
                    </div>
                    <span className={classes.incidentTime}>
                      <LocalTime ms={i.startedAt} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}

// Never show 100.00 for 99.999: round DOWN.
function formatUptime(v: number) {
  return v === 100 ? "100" : (Math.floor(v * 100) / 100).toFixed(2);
}

function StatusSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading status">
      <div className={`${classes.skeleton} ${classes.skeletonTitle}`} />
      <div className={`${classes.banner} ${classes.skeletonBanner}`} />
      <div className={`${classes.panel} ${classes.skeletonPanel}`} />
    </div>
  );
}
