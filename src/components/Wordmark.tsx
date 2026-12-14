// The logo is a single heartbeat trace: the same visual language as the
// response-time traces in the monitor table.
export function Wordmark() {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
        <path
          d="M1 12h5l2.5-7 3.5 14 2.5-10 1.5 3h5"
          fill="none"
          stroke="var(--sc-signal-up)"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span style={{ fontSize: 15, fontWeight: 600, letterSpacing: "-0.01em", color: "var(--sc-ink)" }}>
        statuscraft
      </span>
    </span>
  );
}
