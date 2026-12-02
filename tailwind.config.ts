import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { 950: "#070A16", 900: "#0C1124", 800: "#151B33", 700: "#232A47", 600: "#3A4266", 500: "#5B6387", 400: "#8A91AE", 300: "#B7BCD1", 200: "#DADDE9", 100: "#ECEEF5", 50: "#F6F7FB" },
        brand: { 50: "#EEF0FF", 100: "#E0E3FF", 200: "#C5CAFF", 300: "#A2A7FF", 400: "#7F80FA", 500: "#6461F1", 600: "#5144E4", 700: "#4537C8", 800: "#392FA2", 900: "#312C80" },
        mint: { 400: "#3DD6B0", 500: "#18BF97", 600: "#0E9B7B" },
        amber: { 400: "#FBBF24", 500: "#F59E0B", 600: "#D97706" },
        rose: { 400: "#FB7185", 500: "#F43F5E", 600: "#E11D48" },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "ui-serif", "Georgia", "serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(12,17,36,.04), 0 8px 24px -12px rgba(12,17,36,.12)",
        lift: "0 12px 40px -12px rgba(49,44,128,.35)",
      },
    },
  },
  plugins: [],
} satisfies Config;
