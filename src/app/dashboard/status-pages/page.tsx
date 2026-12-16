import { IconPlus } from "@tabler/icons-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { ButtonLink } from "@/components/ButtonLink";
import { StatusPageActions } from "@/components/StatusPageActions";
import { getMyStatusPages } from "@/lib/queries/status-pages";
import { MAX_STATUS_PAGES_PER_USER } from "@/lib/validation/status-page-options";
import board from "../page.module.css";
import list from "../monitors/monitors.module.css";

export const metadata = { title: "Status pages · StatusCraft" };

export default function StatusPagesPage() {
  return (
    <div className={board.page}>
      <Suspense fallback={<div className={`${board.tableWrap} ${board.skeletonBoard}`} />}>
        <StatusPageList />
      </Suspense>
    </div>
  );
}

async function StatusPageList() {
  await connection();
  const pages = await getMyStatusPages();
  const atLimit = pages.length >= MAX_STATUS_PAGES_PER_USER;

  return (
    <>
      <header className={list.head}>
        <div>
          <div className={board.eyebrow}>
            {pages.length} of {MAX_STATUS_PAGES_PER_USER} used
          </div>
          <h1 className={list.title}>Status pages</h1>
          <p className={list.lede}>Public pages that show your users whether things are working.</p>
        </div>
        {pages.length > 0 && (
          <ButtonLink
            href="/dashboard/status-pages/new"
            leftSection={<IconPlus size={15} stroke={2} />}
            disabled={atLimit}
          >
            New status page
          </ButtonLink>
        )}
      </header>

      <div className={board.tableWrap}>
        {pages.length === 0 ? (
          <div className={list.empty}>
            <div className={list.emptyTitle}>No status pages yet</div>
            <p className={list.emptyText}>
              Pick a few monitors and get a public address like <code>/s/acme</code> to share with
              your users.
            </p>
            <ButtonLink
              href="/dashboard/status-pages/new"
              leftSection={<IconPlus size={15} stroke={2} />}
            >
              Create a status page
            </ButtonLink>
          </div>
        ) : (
          <table className={board.table} style={{ minWidth: 560 }}>
            <thead>
              <tr>
                <th>Page</th>
                <th>Public address</th>
                <th className={board.num}>Monitors</th>
                <th className={list.actionsCell}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.id} className={board.row}>
                  <td>
                    <Link href={`/dashboard/status-pages/${p.id}/edit`} className={list.nameLink}>
                      <span className={board.name}>{p.title}</span>
                    </Link>
                  </td>
                  <td>
                    <a
                      href={`/s/${p.slug}`}
                      target="_blank"
                      rel="noopener"
                      className={`${list.nameLink} ${list.frequency}`}
                    >
                      /s/{p.slug}
                    </a>
                  </td>
                  <td className={`${board.num} ${board.muted}`}>{p.monitorCount}</td>
                  <td className={list.actionsCell}>
                    <StatusPageActions id={p.id} slug={p.slug} title={p.title} />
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
