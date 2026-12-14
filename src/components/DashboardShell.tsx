"use client";
// ^ Client Component: it needs interactivity (mobile menu, dark-mode toggle,
//   reading the current URL). Pages stay Server Components and ship less JS.

import {
  ActionIcon,
  AppShell,
  Box,
  Burger,
  Button,
  CloseButton,
  Group,
  TextInput,
  useMantineColorScheme,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconActivityHeartbeat,
  IconAlertTriangle,
  IconLayoutDashboard,
  IconMoon,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSun,
  IconWorld,
} from "@tabler/icons-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { monitors } from "@/lib/mock-data";
import { StatusDot } from "./StatusDot";
import { Wordmark } from "./Wordmark";
import classes from "./DashboardShell.module.css";

const navItems = [
  { label: "Overview", href: "/dashboard", icon: IconLayoutDashboard },
  { label: "Monitors", href: "/dashboard/monitors", icon: IconActivityHeartbeat, soon: true },
  { label: "Incidents", href: "/dashboard/incidents", icon: IconAlertTriangle, soon: true },
  { label: "Status pages", href: "/dashboard/status-pages", icon: IconWorld, soon: true },
  { label: "Settings", href: "/dashboard/settings", icon: IconSettings, soon: true },
];

export function DashboardShell({ children }: { children: ReactNode }) {
  const [mobileOpened, { toggle, close }] = useDisclosure();
  const pathname = usePathname();
  const { toggleColorScheme } = useMantineColorScheme();

  return (
    <AppShell
      // "alt" layout: the sidebar runs full height, the header sits beside it.
      layout="alt"
      header={{ height: 56 }}
      navbar={{ width: 232, breakpoint: "sm", collapsed: { mobile: !mobileOpened } }}
    >
      <AppShell.Header className={classes.header}>
        <Group h="100%" px="lg" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger
              opened={mobileOpened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label="Toggle navigation"
            />
            <Box hiddenFrom="sm">
              <Wordmark />
            </Box>
            <TextInput
              visibleFrom="sm"
              w={280}
              placeholder="Search monitors"
              aria-label="Search monitors"
              leftSection={<IconSearch size={15} stroke={1.75} />}
              classNames={{ input: classes.search }}
            />
          </Group>

          <Group gap={8} wrap="nowrap">
            <ActionIcon
              variant="subtle"
              color="gray"
              size={36}
              onClick={toggleColorScheme}
              aria-label="Toggle color scheme"
            >
              {/* Render both icons and let CSS hide one. Picking in JS would
                  mismatch, because the server doesn't know the user's theme. */}
              <Box lightHidden h={18}>
                <IconSun size={18} stroke={1.75} />
              </Box>
              <Box darkHidden h={18}>
                <IconMoon size={18} stroke={1.75} />
              </Box>
            </ActionIcon>
            <Button leftSection={<IconPlus size={15} stroke={2} />} visibleFrom="xs">
              New monitor
            </Button>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar className={classes.navbar}>
        <AppShell.Section className={classes.brand}>
          <Wordmark />
          <CloseButton hiddenFrom="sm" onClick={close} aria-label="Close navigation" />
        </AppShell.Section>

        <AppShell.Section grow component="nav" aria-label="Main">
          <div className={classes.sectionLabel}>Workspace</div>
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={classes.link}
                data-active={active || undefined}
                aria-current={active ? "page" : undefined}
                aria-disabled={item.soon || undefined}
                tabIndex={item.soon ? -1 : undefined}
                onClick={close}
              >
                <item.icon size={17} stroke={1.75} />
                {item.label}
                {item.soon && <span className={classes.soon}>soon</span>}
              </Link>
            );
          })}
        </AppShell.Section>

        <AppShell.Section className={classes.footer}>
          <div className={classes.footerStatus}>
            <StatusDot status="up" />
            Checker online
          </div>
          <div className={classes.footerMeta}>{monitors.length} monitors · 1 region</div>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>{children}</AppShell.Main>
    </AppShell>
  );
}
