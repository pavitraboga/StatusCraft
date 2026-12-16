"use client";

import { Button, Checkbox, Stack, Textarea, TextInput } from "@mantine/core";
import { useActionState, useState } from "react";

import {
  slugify,
  type StatusPageFormState,
  type StatusPageFormValues,
} from "@/lib/validation/status-page-options";
import { ButtonLink } from "./ButtonLink";
import form from "./MonitorForm.module.css"; // same panel / section / input styles
import classes from "./StatusPageForm.module.css";

type Props = {
  action: (state: StatusPageFormState, formData: FormData) => Promise<StatusPageFormState>;
  defaults: StatusPageFormValues;
  monitors: { id: string; name: string; url: string }[];
  submitLabel: string;
  /** New pages: fill the address in from the title until it's edited by hand. */
  autoSlug: boolean;
};

export function StatusPageForm(props: Props) {
  const [state, formAction, pending] = useActionState(props.action, {});
  // Re-mount after each submit so the fields show what the server handed back.
  return (
    <FormBody
      key={JSON.stringify(state.values ?? {})}
      {...props}
      state={state}
      formAction={formAction}
      pending={pending}
    />
  );
}

function FormBody({
  defaults,
  monitors,
  submitLabel,
  autoSlug,
  state,
  formAction,
  pending,
}: Props & {
  state: StatusPageFormState;
  formAction: (formData: FormData) => void;
  pending: boolean;
}) {
  const initial = state.values ?? defaults;
  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  const [slugEdited, setSlugEdited] = useState(!autoSlug || initial.slug !== "");
  const chosen = new Set(initial.monitorIds);
  const error = (f: keyof StatusPageFormValues) => state.errors?.[f]?.[0];
  const field = { classNames: { input: form.input, label: form.label } };

  return (
    <form action={formAction} className={form.panel}>
      {state.message && (
        <div className={form.error} role="alert">
          {state.message}
        </div>
      )}

      <div className={form.section}>
        <div className={form.sectionLabel}>Page</div>
        <Stack gap="md">
          <TextInput
            {...field}
            name="title"
            label="Title"
            placeholder="Acme status"
            value={title}
            onChange={(e) => {
              setTitle(e.currentTarget.value);
              if (!slugEdited) setSlug(slugify(e.currentTarget.value));
            }}
            error={error("title")}
            required
          />
          <TextInput
            {...field}
            name="slug"
            label="Public address"
            description="Anyone with this link can see the page. Lowercase letters, numbers and hyphens."
            leftSection={<span className={classes.prefix}>/s/</span>}
            leftSectionWidth={40}
            value={slug}
            onChange={(e) => {
              setSlug(e.currentTarget.value.toLowerCase());
              setSlugEdited(true);
            }}
            error={error("slug")}
            required
          />
          <Textarea
            {...field}
            name="description"
            label="Description"
            description="Optional. Shown under the title."
            placeholder="Live status of the Acme website and API."
            autosize
            minRows={2}
            maxRows={5}
            defaultValue={initial.description}
            error={error("description")}
          />
        </Stack>
      </div>

      <div className={form.section}>
        <div className={form.sectionLabel}>Monitors to show</div>
        {monitors.length === 0 ? (
          <p className={classes.none}>You don&apos;t have any monitors yet. Add one first.</p>
        ) : (
          <div className={classes.list} role="group" aria-label="Monitors to show">
            {monitors.map((m) => (
              <label key={m.id} className={classes.option}>
                <Checkbox
                  name="monitorIds"
                  value={m.id}
                  defaultChecked={chosen.has(m.id)}
                />
                <span className={classes.optionText}>
                  <span className={classes.optionName}>{m.name}</span>
                  <span className={classes.optionUrl}>{m.url}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        {error("monitorIds") && (
          <div className={classes.fieldError} role="alert">
            {error("monitorIds")}
          </div>
        )}
        <p className={classes.hint}>
          Visitors see each monitor&apos;s name and state, never its URL or error details.
        </p>
      </div>

      <div className={form.footer}>
        <ButtonLink href="/dashboard/status-pages" variant="default">
          Cancel
        </ButtonLink>
        <Button type="submit" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
