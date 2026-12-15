"use client";

import { Button, type ButtonProps } from "@mantine/core";
import Link from "next/link";

// A Mantine Button that navigates like a Next.js <Link> (no full page reload).
// It's a Client Component because Server Components can't pass the Link
// FUNCTION as a prop to Button: only plain data crosses that boundary.
// Server Components can use <ButtonLink href="..."> freely.
export function ButtonLink({ href, ...props }: ButtonProps & { href: string }) {
  return <Button component={Link} href={href} {...props} />;
}
