import { connection } from "next/server";
import { Suspense } from "react";

import { StatusPageForm } from "@/components/StatusPageForm";
import { getMyMonitorOptions } from "@/lib/queries/status-pages";
import board from "../../page.module.css";
import list from "../../monitors/monitors.module.css";
import { createStatusPage } from "../actions";

export const metadata = { title: "New status page · StatusCraft" };

export default function NewStatusPagePage() {
  return (
    <div className={board.page}>
      <header className={list.head}>
        <div>
          <div className={board.eyebrow}>Status pages</div>
          <h1 className={list.title}>New status page</h1>
          <p className={list.lede}>A public page for your users. No sign-in needed to view it.</p>
        </div>
      </header>
      <Suspense fallback={<div className={`${board.skeleton} ${list.formSkeleton}`} />}>
        <NewForm />
      </Suspense>
    </div>
  );
}

async function NewForm() {
  await connection();
  const monitors = await getMyMonitorOptions();
  return (
    <StatusPageForm
      action={createStatusPage}
      monitors={monitors}
      submitLabel="Create page"
      autoSlug
      // Start with every monitor ticked: the common case is "show them all".
      defaults={{ title: "", slug: "", description: "", monitorIds: monitors.map((m) => m.id) }}
    />
  );
}
