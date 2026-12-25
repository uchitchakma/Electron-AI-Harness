/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "SF Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      colors: {
        surface: {
          DEFAULT: "#0d0f12",
          elevated: "#13161b",
          hover: "#1a1e25",
          border: "#232830",
        },
        ink: {
          DEFAULT: "#e6eaf0",
          muted: "#9aa3b2",
          subtle: "#667085",
        },
        accent: {
          DEFAULT: "#60a5fa",
          soft: "rgba(96, 165, 250, 0.14)",
        },
      },
    },
  },
  plugins: [],
};
