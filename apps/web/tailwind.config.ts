import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        midnight: "#0f0b08",
        slatePanel: "#1e1610",
        gold: "#d3a95f",
        liberal: { DEFAULT: "#7db3df", deep: "#1f4f78" },
        fascist: { DEFAULT: "#ee6f58", deep: "#8f2a20" },
        ivory: "#efe4cc",
        paper: "#e6d8b8",
        ink: "#241a12",
        success: "#8cc49a",
        warning: "#e5a653",
      },
      fontFamily: {
        display: ["var(--font-display)", "Impact", "sans-serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
