import { connection } from "next/server";
import { Suspense } from "react";

import { AlertSettingsForm } from "@/components/AlertSettingsForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { LocalTime } from "@/components/LocalTime";
import {
  getMyAlertSettings,
  getMyRecentDeliveries,
  type DeliveryView,
} from "@/lib/queries/alerts";
import board from "../page.module.css";
import list from "../monitors/monitors.module.css";
import detail from "../monitors/[id]/detail.module.css";
import { rotateWebhookSecret, saveAlertSettings, sendTestAlert } from "./actions";
import classes from "./alerts.module.css";

export const metadata = { title: "Alerts · StatusCraft" };

export default function AlertsPage() {
  return (
    <div className={board.page}>
      <header className={list.head}>
        <div>
          <div className={board.eyebrow}>Settings</div>
          <h1 className={list.title}>Alerts</h1>
          <p className={list.lede}>
            Where StatusCraft tells you when a monitor goes down, and again when it recovers.
          </p>
        </div>
      </header>

      <Suspense fallback={<div className={`${board.tableWrap} ${board.skeletonBoard}`} />}>
        <Settings />
      </Suspense>

      <Suspense fallback={null}>
        <History />
      </Suspense>
    </div>
  );
}

async function Settings() {
  await connection();
  const s = await getMyAlertSettings();
  return (
    <AlertSettingsForm
      email={s.email}
      defaults={{ emailEnabled: s.emailEnabled, webhookUrl: s.webhookUrl }}
      webhookSecret={s.webhookSecret}
      save={saveAlertSettings}
      // .bind fixes the first argument, the same way updateStatusPage gets its id.
      testEmail={sendTestAlert.bind(null, "email")}
      testWebhook={sendTestAlert.bind(null, "webhook")}
      rotateSecret={rotateWebhookSecret}
    />
  );
}

const EVENT_LABEL = { down: "Down", recovered: "Recovered", test: "Test" } as const;
// Reuse the board's status colors: down = red, recovered = green.
const EVENT_TONE = { down: "down", recovered: "up", test: undefined } as const;

async function History() {
  await connection();
  const rows = await getMyRecentDeliveries();
  const pending = rows.some((r) => r.status === "pending");

  return (
    <section className={detail.section}>
      <AutoRefresh active={pending} />
      <div className={board.boardHead}>
        <h2 className={board.boardTitle}>Recent alerts</h2>
        <span className={board.boardMeta}>Newest first</span>
      </div>
      <div className={board.tableWrap}>
        {rows.length === 0 ? (
          <p className={detail.empty}>
            No alerts yet. Send a test above to check that they reach you.
          </p>
        ) : (
          <table className={board.table} style={{ minWidth: 680 }}>
            <thead>
              <tr>
                <th>When</th>
                <th>Alert</th>
                <th>Sent to</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className={board.row}
                  data-status={r.status === "failed" ? "down" : undefined}
                >
                  <td className={detail.mono}>
                    <LocalTime ms={r.createdAt} />
                  </td>
                  <td>
                    <span className={board.state} data-status={EVENT_TONE[r.event]}>
                      {EVENT_LABEL[r.event]}
                    </span>
                    {r.monitorName && <span className={classes.monitor}>{r.monitorName}</span>}
                  </td>
                  <td className={classes.target}>
                    <span className={classes.channel}>{r.channel}</span> {r.target}
                  </td>
                  <td>
                    <Result r={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function Result({ r }: { r: DeliveryView }) {
  if (r.status === "sent") {
    return (
      <span className={classes.result}>
        Sent{r.attempts > 1 && ` after ${r.attempts} tries`}
      </span>
    );
  }
  if (r.status === "failed") {
    return (
      <span className={classes.result} data-status="failed">
        Failed <span className={classes.error}>{r.lastError}</span>
      </span>
    );
  }
  return (
    <span className={classes.result} data-status="pending">
      {r.attempts === 0 ? "Queued" : `Retrying (${r.attempts} failed)`}
      {r.lastError && <span className={classes.error}>{r.lastError}</span>}
    </span>
  );
}
