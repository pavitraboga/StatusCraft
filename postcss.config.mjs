// PostCSS transforms our CSS before the browser sees it.
// - postcss-preset-mantine: adds helpers like light-dark(), rem(), and @mixin hover/smaller-than
// - postcss-simple-vars:   lets us write $mantine-breakpoint-sm inside CSS modules
const config = {
  plugins: {
    "postcss-preset-mantine": {},
    "postcss-simple-vars": {
      variables: {
        "mantine-breakpoint-xs": "36em",
        "mantine-breakpoint-sm": "48em",
        "mantine-breakpoint-md": "62em",
        "mantine-breakpoint-lg": "75em",
        "mantine-breakpoint-xl": "88em",
      },
    },
  },
};

export default config;
