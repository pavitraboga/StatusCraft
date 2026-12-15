import { createTheme, type MantineColorsTuple } from "@mantine/core";

// Design direction: a monitoring INSTRUMENT, not a generic SaaS dashboard.
// Graphite panel + phosphor-green trace + amber/red warning lamps.
// Color means status. Everything else is neutral structure.

// Phosphor green, like the trace on an oscilloscope screen. Our only accent.
const signal: MantineColorsTuple = [
  "#ecfcee", "#d3f7d8", "#a9eeb3", "#7ce38b", "#57d96a",
  "#3fcb55", "#2fb045", "#238a36", "#1a6629", "#10441b",
];

// Mantine's "dark" scale drives every dark-mode surface, border and text.
// Replacing it with a slightly warm graphite gives the whole UI the
// instrument-panel feel instead of Mantine's default cool blue-gray.
const graphite: MantineColorsTuple = [
  "#e6e8de", // 0 text
  "#c4c7ba",
  "#9a9d90", // 2 dimmed text
  "#6e7166",
  "#34362f", // 4 borders
  "#262822", // 5 hover
  "#1a1b17", // 6 inputs / raised
  "#111210", // 7 page background
  "#0c0d0b",
  "#070806",
];

// Light mode: warm "seismograph paper" grays instead of cool ones.
const paper: MantineColorsTuple = [
  "#f4f3ee", "#eae9e2", "#dcdbd2", "#c9c8be", "#a8a79c",
  "#86857a", "#64635a", "#4a4943", "#33332e", "#1f1f1b",
];

export const theme = createTheme({
  primaryColor: "signal",
  primaryShade: { light: 7, dark: 3 },
  autoContrast: true, // dark text on the bright green button, white on dark green
  colors: { signal, dark: graphite, gray: paper },
  white: "#fdfcf8",
  black: "#1a1b16",

  // Type: IBM Plex has an engineering heritage that suits instrument readouts.
  // Sizes follow a ~1.25 ratio from a 14px base.
  fontFamily: "var(--font-sans), system-ui, sans-serif",
  fontFamilyMonospace: "var(--font-mono), ui-monospace, monospace",
  fontSizes: { xs: "12px", sm: "13px", md: "14px", lg: "16px", xl: "18px" },
  headings: {
    fontFamily: "var(--font-sans), system-ui, sans-serif",
    fontWeight: "600",
  },

  // Small radii: precise tool, not a bubbly consumer app.
  defaultRadius: "sm",
  radius: { xs: "4px", sm: "6px", md: "8px", lg: "10px", xl: "14px" },
  // Note: dark-mode text on filled buttons is set in globals.css. Mantine
  // picks button text color from the LIGHT shade, which is wrong in dark mode.
});
