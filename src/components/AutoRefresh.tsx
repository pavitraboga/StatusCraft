"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// While something is still in progress on the server (an alert waiting for
// the worker), re-fetch the page every few seconds. Stops by itself once the
// server says nothing is pending (`active` = false), or after ~2 minutes.
export function AutoRefresh({ active, everyMs = 3000 }: { active: boolean; everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let runs = 0;
    const timer = setInterval(() => {
      if (++runs > 40) return clearInterval(timer);
      router.refresh(); // re-renders the Server Components with fresh data
    }, everyMs);
    return () => clearInterval(timer);
  }, [active, everyMs, router]);
  return null;
}
