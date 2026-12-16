"use client";

import { Button, CopyButton, Group, PasswordInput, Switch, TextInput } from "@mantine/core";
import { IconCheck, IconCopy, IconSend } from "@tabler/icons-react";
import { useActionState } from "react";

import type {
  AlertSettingsState,
  AlertSettingsValues,
  TestAlertState,
} from "@/lib/validation/alerts-options";
import form from "./MonitorForm.module.css";
import classes from "./AlertSettingsForm.module.css";

type Props = {
  email: string;
  defaults: AlertSettingsValues;
  webhookSecret: string | null;
  save: (state: AlertSettingsState, formData: FormData) => Promise<AlertSettingsState>;
  testEmail: (state: TestAlertState, formData: FormData) => Promise<TestAlertState>;
  testWebhook: (state: TestAlertState, formData: FormData) => Promise<TestAlertState>;
  rotateSecret: () => Promise<void>;
};

export function AlertSettingsForm(props: Props) {
  const [state, saveAction, saving] = useActionState(props.save, {});
  const [emailTest, emailTestAction, testingEmail] = useActionState(props.testEmail, {});
  const [hookTest, hookTestAction, testingHook] = useActionState(props.testWebhook, {});
  const values = state.values ?? props.defaults;
  const error = (f: keyof AlertSettingsValues) => state.errors?.[f]?.[0];
  const field = { classNames: { input: form.input, label: form.label } };

  return (
    // key: re-mount after each save so the fields show what the server kept.
    <form key={JSON.stringify(values)} action={saveAction} className={form.panel}>
      {state.message && (
        <div className={form.error} role="alert">
          {state.message}
        </div>
      )}

      <div className={form.section}>
        <div className={form.sectionLabel}>Email</div>
        <Switch
          name="emailEnabled"
          defaultChecked={values.emailEnabled}
          label={
            <>
              Email me at <span className={classes.address}>{props.email}</span>
            </>
          }
          description="When a monitor goes down (confirmed by a second check) and when it recovers."
          classNames={{ label: classes.switchLabel, description: classes.switchHint }}
        />
        <div className={classes.testRow}>
          {/* formAction: this button submits the SAME form to a different
              Server Action, so it can live inside the form. */}
          <Button
            type="submit"
            formAction={emailTestAction}
            loading={testingEmail}
            variant="default"
            size="xs"
            leftSection={<IconSend size={14} stroke={1.75} />}
          >
            Send test email
          </Button>
          <TestMessage state={emailTest} />
        </div>
      </div>

      <div className={form.section}>
        <div className={form.sectionLabel}>Webhook</div>
        <TextInput
          {...field}
          name="webhookUrl"
          label="Webhook URL"
          description="Optional. We POST JSON here on every alert. Works with Slack and Discord incoming webhooks."
          placeholder="https://hooks.slack.com/services/…"
          defaultValue={values.webhookUrl}
          error={error("webhookUrl")}
          classNames={{ ...field.classNames, input: `${form.input} ${classes.mono}` }}
        />

        {props.webhookSecret && (
          <div className={classes.secret}>
            <Group gap={8} align="flex-end" wrap="nowrap">
              <PasswordInput
                label="Signing secret"
                value={props.webhookSecret}
                readOnly
                className={classes.grow}
                classNames={{ input: `${form.input} ${classes.mono}`, label: form.label }}
              />
              <CopyButton value={props.webhookSecret}>
                {({ copied, copy }) => (
                  <Button
                    variant="default"
                    onClick={copy}
                    leftSection={copied ? <IconCheck size={14} /> : <IconCopy size={14} stroke={1.75} />}
                  >
                    {copied ? "Copied" : "Copy"}
                  </Button>
                )}
              </CopyButton>
              <Button type="submit" variant="subtle" color="gray" formAction={props.rotateSecret}>
                Rotate
              </Button>
            </Group>
            <p className={classes.hint}>
              Each request has an <code>X-StatusCraft-Signature: v1=…</code> header: the HMAC-SHA256
              of <code>{"<timestamp>.<body>"}</code> with this secret. The timestamp is in{" "}
              <code>X-StatusCraft-Timestamp</code>.
            </p>
          </div>
        )}

        <div className={classes.testRow}>
          <Button
            type="submit"
            formAction={hookTestAction}
            loading={testingHook}
            variant="default"
            size="xs"
            leftSection={<IconSend size={14} stroke={1.75} />}
          >
            Send test webhook
          </Button>
          <TestMessage state={hookTest} />
        </div>
      </div>

      <div className={form.footer}>
        {state.saved && (
          <span className={classes.saved} role="status">
            Saved
          </span>
        )}
        <Button type="submit" loading={saving}>
          Save alert settings
        </Button>
      </div>
    </form>
  );
}

function TestMessage({ state }: { state: TestAlertState }) {
  if (!state.message) return null;
  return (
    <span className={classes.testMessage} data-ok={state.ok || undefined} role="status">
      {state.message}
    </span>
  );
}
