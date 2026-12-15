"use client";

import { ActionIcon, Button, Group, Menu, Modal, Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconDots,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
} from "@tabler/icons-react";
import Link from "next/link";
import { useTransition } from "react";

import { deleteMonitor, setMonitorPaused } from "@/app/dashboard/monitors/actions";

// The "..." menu on each monitor row.
// Server Actions can be called like normal async functions from the browser.
// useTransition gives us an `isPending` flag while the call is in flight.
export function MonitorActions({
  id,
  name,
  paused,
  onOwnPage = false,
}: {
  id: string;
  name: string;
  paused: boolean;
  /** On the monitor's own page: hide "Edit" (there's a button) and leave after deleting. */
  onOwnPage?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, confirm] = useDisclosure(false);

  return (
    <>
      <Menu position="bottom-end" width={200} offset={4}>
        <Menu.Target>
          <ActionIcon
            variant="subtle"
            color="gray"
            size={32}
            loading={isPending}
            aria-label={`Actions for ${name}`}
          >
            <IconDots size={18} stroke={1.75} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {!onOwnPage && (
            <Menu.Item
              component={Link}
              href={`/dashboard/monitors/${id}/edit`}
              leftSection={<IconPencil size={16} stroke={1.75} />}
            >
              Edit
            </Menu.Item>
          )}
          <Menu.Item
            leftSection={
              paused ? (
                <IconPlayerPlay size={16} stroke={1.75} />
              ) : (
                <IconPlayerPause size={16} stroke={1.75} />
              )
            }
            onClick={() => startTransition(() => setMonitorPaused(id, !paused))}
          >
            {paused ? "Resume checks" : "Pause checks"}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item
            color="red"
            leftSection={<IconTrash size={16} stroke={1.75} />}
            onClick={confirm.open}
          >
            Delete…
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>

      {/* Deleting throws away the whole check history, so ask first. */}
      <Modal opened={confirmOpen} onClose={confirm.close} title={`Delete ${name}?`} centered>
        <Text size="sm" c="dimmed">
          Its check history and incidents are deleted too. This can&apos;t be undone.
        </Text>
        <Group justify="flex-end" mt="lg" gap="sm">
          <Button variant="default" onClick={confirm.close}>
            Cancel
          </Button>
          <Button
            color="red"
            loading={isPending}
            onClick={() =>
              startTransition(async () => {
                await deleteMonitor(id, onOwnPage);
                confirm.close();
              })
            }
          >
            Delete monitor
          </Button>
        </Group>
      </Modal>
    </>
  );
}
