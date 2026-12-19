/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        paytm: {
          navy: "#002970",
          cyan: "#00BAF2",
          light: "#E6F7FD",
        },
      },
    },
  },
  plugins: [],
};
