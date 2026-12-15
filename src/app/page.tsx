import { Button, Center, Group, Stack, Text, Title } from "@mantine/core";
import { Wordmark } from "@/components/Wordmark";

// Placeholder landing page. We'll design a proper marketing page later.
export default function Home() {
  return (
    <Center mih="100vh" p="md">
      <Stack align="center" gap="lg" maw={560} ta="center">
        <Wordmark />
        <Title order={1} fz={36} lh={1.15} style={{ letterSpacing: "-0.02em", textWrap: "balance" }}>
          Know when your site goes down, before your users do.
        </Title>
        <Text c="dimmed" style={{ textWrap: "pretty" }}>
          StatusCraft checks your websites and APIs around the clock, alerts you
          the moment something breaks, and gives you a public status page.
        </Text>
        {/* component="a" renders the Button as a link. */}
        <Group gap="sm">
          <Button component="a" href="/signup" size="md">
            Create account
          </Button>
          <Button component="a" href="/dashboard" size="md" variant="default">
            Sign in
          </Button>
        </Group>
      </Stack>
    </Center>
  );
}
