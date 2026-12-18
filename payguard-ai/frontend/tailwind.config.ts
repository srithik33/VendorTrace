import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: "#FAF9F6",
        ink: "#1C1917",
        brand: {
          50: "#ECFDF5",
          100: "#D1FAE5",
          200: "#A7F3D0",
          300: "#6EE7B7",
          400: "#34D399",
          500: "#10B981",
          600: "#059669",
          700: "#047857",
          800: "#065F46",
          900: "#064E3B",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-fraunces)", "Georgia", "serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(28,25,23,0.04), 0 14px 34px -22px rgba(28,25,23,0.22)",
        lift: "0 2px 4px rgba(28,25,23,0.04), 0 22px 48px -24px rgba(28,25,23,0.28)",
        glow: "0 0 0 6px rgba(4,120,87,0.08), 0 14px 34px -18px rgba(4,120,87,0.35)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "step-in": {
          "0%": { opacity: "0", transform: "translateX(-6px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "pop-in": {
          "0%": { opacity: "0", transform: "scale(0.96)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.45" },
        },
        "shimmer": {
          "0%": { backgroundPosition: "-600px 0" },
          "100%": { backgroundPosition: "600px 0" },
        },
        "toast-in": {
          "0%": { opacity: "0", transform: "translateY(10px) scale(0.98)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "drawer-in": {
          "0%": { opacity: "0", transform: "translateX(32px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "ring-pulse": {
          "0%": { boxShadow: "0 0 0 0 rgba(4,120,87,0.35)" },
          "70%": { boxShadow: "0 0 0 10px rgba(4,120,87,0)" },
          "100%": { boxShadow: "0 0 0 0 rgba(4,120,87,0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 420ms cubic-bezier(0.22, 1, 0.36, 1) both",
        "fade-in": "fade-in 300ms ease both",
        "step-in": "step-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both",
        "pop-in": "pop-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both",
        "pulse-soft": "pulse-soft 1.8s ease-in-out infinite",
        "shimmer": "shimmer 1.6s linear infinite",
        "toast-in": "toast-in 260ms cubic-bezier(0.22, 1, 0.36, 1) both",
        "drawer-in": "drawer-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both",
        "ring-pulse": "ring-pulse 1.8s ease-out 1",
      },
    },
  },
  plugins: [],
};

export default config;
