import { DashboardShell } from "@/components/DashboardShell";

// Every page under /dashboard is rendered inside this layout.
// When you navigate between dashboard pages, the shell stays mounted
// and only {children} changes, so the sidebar never flickers.
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return <DashboardShell>{children}</DashboardShell>;
}
