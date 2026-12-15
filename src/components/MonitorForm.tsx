"use client";

import { Button, NumberInput, Select, SimpleGrid, Stack, TextInput } from "@mantine/core";
import { useActionState } from "react";

import {
  INTERVAL_OPTIONS,
  type MonitorField,
  type MonitorFormState,
} from "@/lib/validation/monitor-options";
import { ButtonLink } from "./ButtonLink";
import classes from "./MonitorForm.module.css";

type Props = {
  // A Server Action. Passing it from a Server Component to this Client
  // Component is allowed: the browser gets a reference, not the code.
  action: (state: MonitorFormState, formData: FormData) => Promise<MonitorFormState>;
  defaults: Record<MonitorField, string>;
  submitLabel: string;
};

export function MonitorForm({ action, defaults, submitLabel }: Props) {
  // useActionState wires the form to the Server Action:
  //  - state:   whatever the action last returned (errors + typed values)
  //  - formAction: pass this to <form action>
  //  - pending: true while the request is in flight
  const [state, formAction, pending] = useActionState(action, {});

  const value = (f: MonitorField) => state.values?.[f] ?? defaults[f];
  const error = (f: MonitorField) => state.errors?.[f]?.[0];
  const field = { classNames: { input: classes.input, label: classes.label } };

  return (
    // React resets a form after its action finishes. The changing key makes
    // the form re-mount with the values the server handed back, so a
    // validation error never wipes what the user typed.
    <form key={JSON.stringify(state.values ?? {})} action={formAction} className={classes.panel}>
      {state.message && (
        <div className={classes.error} role="alert">
          {state.message}
        </div>
      )}

      <div className={classes.section}>
        <div className={classes.sectionLabel}>Target</div>
        <Stack gap="md">
          <TextInput
            {...field}
            name="name"
            label="Name"
            placeholder="Marketing site"
            defaultValue={value("name")}
            error={error("name")}
            required
          />
          <TextInput
            {...field}
            name="url"
            type="url"
            label="URL"
            placeholder="https://example.com/health"
            description="We send a GET request here and expect a 2xx or 3xx answer."
            defaultValue={value("url")}
            error={error("url")}
            required
          />
          <Select
            {...field}
            name="intervalSeconds"
            label="Check frequency"
            data={INTERVAL_OPTIONS}
            defaultValue={value("intervalSeconds")}
            error={error("intervalSeconds")}
            allowDeselect={false}
            checkIconPosition="right"
          />
        </Stack>
      </div>

      <div className={classes.section}>
        <div className={classes.sectionLabel}>Thresholds</div>
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <NumberInput
            {...field}
            name="timeoutSeconds"
            label="Timeout"
            description="No answer by then = down"
            rightSection={<span className={classes.unit}>s</span>}
            min={1}
            max={60}
            allowDecimal={false}
            defaultValue={value("timeoutSeconds")}
            error={error("timeoutSeconds")}
          />
          <NumberInput
            {...field}
            name="degradedThresholdMs"
            label="Slow after"
            description="Slower answers = degraded"
            rightSection={<span className={classes.unit}>ms</span>}
            rightSectionWidth={40}
            min={100}
            max={30000}
            step={100}
            allowDecimal={false}
            defaultValue={value("degradedThresholdMs")}
            error={error("degradedThresholdMs")}
          />
        </SimpleGrid>
      </div>

      <div className={classes.footer}>
        <ButtonLink href="/dashboard/monitors" variant="default">
          Cancel
        </ButtonLink>
        <Button type="submit" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
