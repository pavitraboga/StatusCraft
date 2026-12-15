// Browser-safe constants and types shared by the monitor form (client) and
// the Server Actions. Kept apart from monitor.ts, which imports node:net and
// therefore can't be bundled for the browser.

// Allowed check intervals, in seconds. A fixed list (not "any number") keeps
// load predictable: nobody can ask us to check a site every 1 second.
export const INTERVAL_OPTIONS = [
  { value: "30", label: "Every 30 seconds" },
  { value: "60", label: "Every minute" },
  { value: "120", label: "Every 2 minutes" },
  { value: "300", label: "Every 5 minutes" },
  { value: "600", label: "Every 10 minutes" },
];

// Per-account cap. Limits cost and abuse (each monitor = up to 2,880 requests/day).
export const MAX_MONITORS_PER_USER = 20;

export type MonitorField =
  | "name"
  | "url"
  | "intervalSeconds"
  | "timeoutSeconds"
  | "degradedThresholdMs";

// What a form action returns to the form when something's wrong.
export type MonitorFormState = {
  errors?: Partial<Record<MonitorField, string[]>>;
  message?: string; // a problem that isn't about one field
  values?: Partial<Record<MonitorField, string>>; // what the user typed, to refill the form
};
