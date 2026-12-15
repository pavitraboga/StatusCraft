import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import classes from "../auth.module.css";

export const metadata: Metadata = { title: "Sign in · StatusCraft" };

export default function LoginPage() {
  return (
    <>
      <div className={classes.eyebrow}>Sign in</div>
      <h1 className={classes.title}>Welcome back</h1>
      <p className={classes.lede}>Check on your monitors and open incidents.</p>
      {/* AuthForm reads ?next= from the URL (request data), so it sits in
          Suspense. Everything above it is part of the instant static shell. */}
      <Suspense>
        <AuthForm mode="login" />
      </Suspense>
    </>
  );
}
