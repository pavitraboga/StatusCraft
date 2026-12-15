"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// false on the server AND during the browser's first (hydration) render,
// true right after. Use it for output that must differ between the two,
// like times in the viewer's own timezone: render the server's version
// first (so the HTML matches and React doesn't complain), then switch.
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true, // browser
    () => false, // server + hydration
  );
}
