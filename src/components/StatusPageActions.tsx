"use client";

import { ActionIcon, Button, Group, Menu, Modal, Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconDots, IconExternalLink, IconPencil, IconTrash } from "@tabler/icons-react";
import Link from "next/link";
import { useTransition } from "react";

import { deleteStatusPage } from "@/app/dashboard/status-pages/actions";

// The "..." menu on each status page row.
export function StatusPageActions({ id, slug, title }: { id: string; slug: string; title: string }) {
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, confirm] = useDisclosure(false);

  return (
    <>
      <Menu position="bottom-end" width={210} offset={4}>
        <Menu.Target>
          <ActionIcon
            variant="subtle"
            color="gray"
            size={32}
            loading={isPending}
            aria-label={`Actions for ${title}`}
          >
            <IconDots size={18} stroke={1.75} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item
            component="a"
            href={`/s/${slug}`}
            target="_blank"
            rel="noopener"
            leftSection={<IconExternalLink size={16} stroke={1.75} />}
          >
            Open public page
          </Menu.Item>
          <Menu.Item
            component={Link}
            href={`/dashboard/status-pages/${id}/edit`}
            leftSection={<IconPencil size={16} stroke={1.75} />}
          >
            Edit
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item color="red" leftSection={<IconTrash size={16} stroke={1.75} />} onClick={confirm.open}>
            Delete…
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>

      <Modal opened={confirmOpen} onClose={confirm.close} title={`Delete ${title}?`} centered>
        <Text size="sm" c="dimmed">
          The public address /s/{slug} stops working right away. Your monitors and their history
          are not affected.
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
                await deleteStatusPage(id);
                confirm.close();
              })
            }
          >
            Delete page
          </Button>
        </Group>
      </Modal>
    </>
  );
}
