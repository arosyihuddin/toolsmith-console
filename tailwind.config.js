/** @type {import('tailwindcss').Config} */

// Semantic colour tokens are defined as RGB channel triplets in
// src/lib/styles/tokens.css so Tailwind opacity modifiers (bg-accent/10) work
// and a theme switch only has to swap CSS variables — no `dark:` duplication.
const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  darkMode: ['class', '.dark'],
  content: ['./index.html', './src/**/*.{html,js,svelte,ts}'],
  theme: {
    fontFamily: {
      sans: ['"Geist Variable"', 'Geist', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
      mono: ['"Geist Mono Variable"', 'Geist Mono', 'ui-monospace', '"SF Mono"', 'Menlo', 'Consolas', 'monospace'],
    },
    fontSize: {
      xs: ['11.5px', '16px'],
      sm: ['12.5px', '18px'],
      base: ['13.5px', '20px'],
      md: ['14.5px', '22px'],
      lg: ['16px', '24px'],
      xl: ['20px', '28px'],
      '2xl': ['26px', '34px'],
      '3xl': ['34px', '42px'],
      '4xl': ['44px', '52px'],
    },
    extend: {
      colors: {
        canvas: token('canvas'),
        surface: {
          DEFAULT: token('surface'),
          raised: token('surface-raised'),
          hover: token('surface-hover'),
          active: token('surface-active'),
        },
        line: {
          DEFAULT: token('line'),
          strong: token('line-strong'),
          field: token('field-line'),
        },
        field: token('field'),
        pop: token('pop'),
        button: token('button'),
        fg: {
          DEFAULT: token('fg'),
          muted: token('fg-muted'),
          subtle: token('fg-subtle'),
          faint: token('fg-faint'),
        },
        accent: {
          DEFAULT: token('accent'),
          hover: token('accent-hover'),
          link: token('accent-link'),
          fg: token('accent-fg'),
        },
        success: token('success'),
        warning: token('warning'),
        danger: token('danger'),
        info: token('info'),
      },
      borderRadius: {
        sm: '6px',
        DEFAULT: '8px',
        md: '8px',
        lg: '10px',
        xl: '14px',
        '2xl': '18px',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        pop: 'var(--shadow-pop)',
      },
      transitionDuration: { DEFAULT: '120ms' },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'pop-in': {
          from: { opacity: '0', transform: 'translateY(-2px) scale(.98)' },
          to: { opacity: '1', transform: 'none' },
        },
      },
      animation: {
        'fade-in': 'fade-in 120ms ease-out',
        'pop-in': 'pop-in 120ms ease-out',
      },
    },
  },
  plugins: [],
};
