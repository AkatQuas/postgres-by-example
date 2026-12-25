/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx}",
    "./node_modules/@tabularis/explain/dist/**/*.{js,mjs}",
  ],
  theme: {
    extend: {
      colors: {
        background: "rgb(var(--background) / <alpha-value>)",
        foreground: "rgb(var(--foreground) / <alpha-value>)",
        card: "rgb(var(--card) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        border: "rgb(var(--border) / <alpha-value>)",
        accent: {
          DEFAULT: "rgb(var(--accent) / <alpha-value>)",
          info: "rgb(var(--accent) / <alpha-value>)",
          warning: "rgb(var(--warning) / <alpha-value>)",
          error: "rgb(var(--danger) / <alpha-value>)",
          success: "rgb(var(--ok) / <alpha-value>)",
          secondary: "rgb(var(--muted) / <alpha-value>)",
        },
        danger: "rgb(var(--danger) / <alpha-value>)",
        ok: "rgb(var(--ok) / <alpha-value>)",
        primary: "rgb(var(--foreground) / <alpha-value>)",
        secondary: "rgb(var(--secondary) / <alpha-value>)",
        base: "rgb(var(--background) / <alpha-value>)",
        elevated: "rgb(var(--card) / <alpha-value>)",
        surface: {
          DEFAULT: "rgb(var(--card) / <alpha-value>)",
          secondary: "rgb(var(--surface-secondary) / <alpha-value>)",
        },
        default: "rgb(var(--border) / <alpha-value>)",
        strong: "rgb(var(--strong) / <alpha-value>)",
        focus: "rgb(var(--accent) / <alpha-value>)",
        "warning-text": "rgb(var(--warning) / <alpha-value>)",
      },
    },
  },
  plugins: [],
};
