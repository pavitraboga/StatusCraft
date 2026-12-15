"use client";

import { Avatar, Menu, UnstyledButton } from "@mantine/core";
import { IconLogout } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";

// Receives plain props from a Server Component (which read the session).
// It never sees the session cookie or token itself.
export function UserMenu({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    await authClient.signOut(); // deletes the session row + clears the cookie
    router.push("/login");
    router.refresh();
  }

  return (
    <Menu position="bottom-end" width={240} offset={6}>
      <Menu.Target>
        <UnstyledButton aria-label={`Account menu for ${name}`}>
          <Avatar name={name} color="initials" size={32} radius="xl" />
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          <div style={{ fontSize: 13, fontWeight: 500, color: "var(--sc-ink)" }}>{name}</div>
          <div
            style={{
              fontFamily: "var(--mantine-font-family-monospace)",
              fontSize: 11,
              color: "var(--sc-ink-faint)",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {email}
          </div>
        </Menu.Label>
        <Menu.Divider />
        <Menu.Item
          leftSection={<IconLogout size={16} stroke={1.75} />}
          onClick={signOut}
          disabled={signingOut}
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
