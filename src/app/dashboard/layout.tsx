import { Suspense } from "react";
import { CheckerStatus } from "@/components/CheckerStatus";
import { DashboardShell } from "@/components/DashboardShell";

// Every page under /dashboard is rendered inside this layout.
// The shell renders instantly; the checker status streams in when the
// database answers. That's what the <Suspense> boundary allows.
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <DashboardShell
      footer={
        <Suspense fallback={null}>
          <CheckerStatus />
        </Suspense>
      }
    >
      {children}
    </DashboardShell>
  );
}
