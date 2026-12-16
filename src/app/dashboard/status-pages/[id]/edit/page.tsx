import { Suspense } from "react";

import { StatusPageForm } from "@/components/StatusPageForm";
import { getMyMonitorOptions, getMyStatusPage } from "@/lib/queries/status-pages";
import board from "../../../page.module.css";
import list from "../../../monitors/monitors.module.css";
import { updateStatusPage } from "../../actions";

export const metadata = { title: "Edit status page · StatusCraft" };

export default function EditStatusPagePage({
  params,
}: PageProps<"/dashboard/status-pages/[id]/edit">) {
  return (
    <div className={board.page}>
      <Suspense fallback={<div className={`${board.skeleton} ${list.formSkeleton}`} />}>
        <EditForm params={params} />
      </Suspense>
    </div>
  );
}

async function EditForm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Both queries are scoped to the signed-in user; the first 404s otherwise.
  const [page, monitors] = await Promise.all([getMyStatusPage(id), getMyMonitorOptions()]);

  return (
    <>
      <header className={list.head}>
        <div>
          <div className={board.eyebrow}>Status pages</div>
          <h1 className={list.title}>Edit {page.title}</h1>
        </div>
      </header>
      <StatusPageForm
        action={updateStatusPage.bind(null, page.id)}
        monitors={monitors}
        submitLabel="Save changes"
        autoSlug={false}
        defaults={{
          title: page.title,
          slug: page.slug,
          description: page.description ?? "",
          monitorIds: page.monitorIds,
        }}
      />
    </>
  );
}
