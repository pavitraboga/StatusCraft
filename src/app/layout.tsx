import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import {
  ColorSchemeScript,
  MantineProvider,
  mantineHtmlProps,
} from "@mantine/core";

// Mantine's base styles must be imported once, at the root.
import "@mantine/core/styles.css";
import "./globals.css";

import { theme } from "@/theme";

// next/font downloads the font at build time and self-hosts it,
// so there is no request to Google when a user visits.
const plexSans = IBM_Plex_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});
const plexMono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "StatusCraft",
  description: "Uptime monitoring and public status pages",
};

// The root layout wraps EVERY page. It renders <html> and <body> exactly once.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // mantineHtmlProps suppresses a hydration warning: Mantine sets the
    // color-scheme attribute on <html> in the browser before React loads.
    <html
      lang="en"
      className={`${plexSans.variable} ${plexMono.variable}`}
      {...mantineHtmlProps}
    >
      <head>
        {/* Tiny inline script that applies dark/light mode before first paint (no flash). */}
        <ColorSchemeScript defaultColorScheme="dark" />
      </head>
      <body>
        <MantineProvider theme={theme} defaultColorScheme="dark">
          {children}
        </MantineProvider>
      </body>
    </html>
  );
}
