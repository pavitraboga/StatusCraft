import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import classes from "../auth.module.css";

export const metadata: Metadata = { title: "Create account · StatusCraft" };

export default function SignupPage() {
  return (
    <>
      <div className={classes.eyebrow}>Create account</div>
      <h1 className={classes.title}>Start monitoring in a minute</h1>
      <p className={classes.lede}>
        Add your sites, and StatusCraft tells you the moment one stops answering.
      </p>
      <Suspense>
        <AuthForm mode="signup" />
      </Suspense>
    </>
  );
}
