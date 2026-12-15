import { Skeleton } from "@mantine/core";
import { Suspense } from "react";

import { CheckerStatus } from "@/components/CheckerStatus";
import { DashboardShell } from "@/components/DashboardShell";
import { UserMenu } from "@/components/UserMenu";
import { getCurrentUser } from "@/lib/session";

// Every page under /dashboard is rendered inside this layout.
// The shell renders instantly. The two pieces that need the session (the
// user menu and the checker status) stream in behind their own <Suspense>,
// so neither blocks the page. (The Next.js docs call this "push dynamic
// access down": never await the session at the top of a layout.)
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <DashboardShell
      userMenu={
        <Suspense fallback={<Skeleton circle height={32} />}>
          <CurrentUserMenu />
        </Suspense>
      }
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

async function CurrentUserMenu() {
  const user = await getCurrentUser();
  return <UserMenu name={user.name} email={user.email} />;
}
