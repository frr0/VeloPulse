/**
 * Colours come from CSS variables (src/index.css), so one class serves both
 * themes. `white`, `black` and `slate` follow the theme too: in the light theme
 * they swap ends, which keeps every "light text on dark surface" pair readable.
 * `on-accent` (white) and `ink` (near black) never change: they are the text
 * on solid accent buttons.
 */
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

const TOKENS = [
  // surfaces, darkest to lightest in the dark theme
  'page', 'panel', 'panel-2', 'panel-3', 'panel-4', 'panel-5', 'card',
  'raised', 'raised-b', 'raised-2', 'raised-2b', 'raised-2c', 'raised-3',
  'line', 'line-2', 'grid',
  // text
  'fg', 'fg-2', 'muted', 'muted-b', 'muted-2', 'faint',
  // accents
  'mint', 'mint-hi', 'mint-hi2', 'primary', 'primary-2', 'primary-deep', 'sky',
  'green', 'yellow', 'amber', 'coral', 'purple', 'indigo', 'cyan',
  // text on a solid mint button: dark on the bright dark-theme mint, white on the deeper light one
  'on-mint',
];

const SLATE = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        v: Object.fromEntries(TOKENS.map((name) => [name, v(name)])),
        white: v('white'),
        black: v('black'),
        slate: Object.fromEntries(SLATE.map((step) => [step, v(`slate-${step}`)])),
        'on-accent': '#ffffff',
        ink: '#06120d',
      },
    },
  },
  plugins: [],
};
