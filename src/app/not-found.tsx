import { ButtonLink } from "@/components/ButtonLink";
import { Wordmark } from "@/components/Wordmark";

// Shown for unknown URLs AND whenever code calls notFound(), e.g. opening
// a monitor that doesn't exist or belongs to someone else.
export default function NotFound() {
  return (
    <main
      style={{
        display: "grid",
        placeItems: "center",
        minHeight: "100vh",
        padding: 24,
        textAlign: "center",
      }}
    >
      <div style={{ maxWidth: 380 }}>
        <Wordmark />
        <div
          style={{
            marginTop: 28,
            fontFamily: "var(--mantine-font-family-monospace)",
            fontSize: 11,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "var(--sc-ink-faint)",
          }}
        >
          404 · No signal
        </div>
        <h1 style={{ margin: "8px 0 6px", fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
          Nothing at this address
        </h1>
        <p style={{ fontSize: 14, color: "var(--sc-ink-soft)", marginBottom: 20 }}>
          The page doesn&apos;t exist, or you don&apos;t have access to it.
        </p>
        <ButtonLink href="/dashboard" variant="default">
          Back to dashboard
        </ButtonLink>
      </div>
    </main>
  );
}
