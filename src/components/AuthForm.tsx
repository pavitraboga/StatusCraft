"use client";

import { Button, PasswordInput, Stack, TextInput } from "@mantine/core";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { authClient } from "@/lib/auth-client";
import classes from "@/app/(auth)/auth.module.css";

// Only allow redirects to paths on OUR site. Without this check, a link like
// /login?next=https://evil.example would send users off-site after logging
// in (an "open redirect", a classic phishing trick). "//evil.example" is
// also an off-site URL, which is why we reject a leading "//" too.
function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // stop the browser's default full-page form POST
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));

    setPending(true);
    setError(null);

    // Better Auth returns { data, error } instead of throwing.
    const { error } =
      mode === "signup"
        ? await authClient.signUp.email({ name: String(form.get("name")), email, password })
        : await authClient.signIn.email({ email, password });

    if (error) {
      setError(error.message ?? "Something went wrong. Please try again.");
      setPending(false);
      return;
    }
    // The session cookie is now set. Go to the app and re-render server
    // components so they see the signed-in user.
    router.push(next);
    router.refresh();
  }

  const fieldClasses = { input: classes.input, label: classes.label };

  return (
    <>
      <form className={classes.panel} onSubmit={onSubmit}>
        <Stack gap="md">
          {error && (
            <div className={classes.error} role="alert">
              {error}
            </div>
          )}
          {mode === "signup" && (
            <TextInput
              name="name"
              label="Name"
              autoComplete="name"
              required
              classNames={fieldClasses}
            />
          )}
          <TextInput
            name="email"
            type="email"
            label="Email"
            autoComplete="email"
            required
            classNames={fieldClasses}
          />
          <PasswordInput
            name="password"
            label="Password"
            // Tells password managers whether to fill or to generate a password.
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            minLength={8}
            description={mode === "signup" ? "At least 8 characters" : undefined}
            required
            classNames={fieldClasses}
          />
          <Button type="submit" loading={pending} fullWidth mt={4}>
            {mode === "signup" ? "Create account" : "Sign in"}
          </Button>
        </Stack>
      </form>

      <p className={classes.switch}>
        {mode === "signup" ? (
          <>
            Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
          </>
        ) : (
          <>
            New to StatusCraft? <Link href={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link>
          </>
        )}
      </p>
    </>
  );
}
