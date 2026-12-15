import { Suspense } from "react";

import { MonitorForm } from "@/components/MonitorForm";
import { getMyMonitor } from "@/lib/queries/monitors";
import board from "../../../page.module.css";
import classes from "../../monitors.module.css";
import { updateMonitor } from "../../actions";

export const metadata = { title: "Edit monitor · StatusCraft" };

// [id] in the folder name = a dynamic segment: /dashboard/monitors/abc-123/edit
// gives params = { id: "abc-123" }. params is a Promise, and reading it is
// request-time work, so it happens inside <Suspense>.
export default function EditMonitorPage({ params }: PageProps<"/dashboard/monitors/[id]/edit">) {
  return (
    <div className={board.page}>
      <Suspense fallback={<div className={`${board.skeleton} ${classes.formSkeleton}`} />}>
        <EditMonitor params={params} />
      </Suspense>
    </div>
  );
}

async function EditMonitor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const monitor = await getMyMonitor(id); // 404s unless it's yours

  return (
    <>
      <header className={classes.head}>
        <div>
          <div className={board.eyebrow}>Monitors</div>
          <h1 className={classes.title}>Edit {monitor.name}</h1>
        </div>
      </header>
      <MonitorForm
        // .bind fixes the first argument (the id). The form adds the rest.
        action={updateMonitor.bind(null, monitor.id)}
        submitLabel="Save changes"
        defaults={{
          name: monitor.name,
          url: monitor.url,
          intervalSeconds: String(monitor.intervalSeconds),
          timeoutSeconds: String(monitor.timeoutMs / 1000),
          degradedThresholdMs: String(monitor.degradedThresholdMs),
        }}
      />
    </>
  );
}
