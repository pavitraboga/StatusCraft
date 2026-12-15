import { MonitorForm } from "@/components/MonitorForm";
import board from "../../page.module.css";
import classes from "../monitors.module.css";
import { createMonitor } from "../actions";

export const metadata = { title: "New monitor · StatusCraft" };

// Fully static: no request data here, so Next.js prerenders it.
// The Server Action does the auth check when the form is submitted.
export default function NewMonitorPage() {
  return (
    <div className={board.page}>
      <header className={classes.head}>
        <div>
          <div className={board.eyebrow}>Monitors</div>
          <h1 className={classes.title}>New monitor</h1>
          <p className={classes.lede}>StatusCraft checks it on the schedule you pick.</p>
        </div>
      </header>
      <MonitorForm
        action={createMonitor}
        submitLabel="Create monitor"
        defaults={{
          name: "",
          url: "",
          intervalSeconds: "60",
          timeoutSeconds: "10",
          degradedThresholdMs: "1500",
        }}
      />
    </div>
  );
}
