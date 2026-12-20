/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Theme-driven: Paytm colours on the vendor phone, the Detect palette on laptop pages (see index.css).
        paytm: {
          navy: "rgb(var(--c-navy) / <alpha-value>)",
          cyan: "rgb(var(--c-cyan) / <alpha-value>)",
          light: "rgb(var(--c-light) / <alpha-value>)",
        },
        detect: {
          50: "#eaf2f7",
          100: "#d6e7f0",
          300: "#94bfd4",
          500: "#006699",
          600: "#005a87",
          700: "#004e74",
          gold: "#FFD700",
          surface: "#f4f7fc",
          secondary: "#e2f5ff",
        },
      },
    },
  },
  plugins: [],
};
