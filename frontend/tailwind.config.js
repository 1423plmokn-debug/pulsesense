/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Inter"', "system-ui", "sans-serif"],
        arabic: ['"Cairo"', '"Tajawal"', "system-ui", "sans-serif"],
      },
      colors: {
        coral: {
          50: "#FFF1ED",
          100: "#FFE0D7",
          200: "#FBC1B2",
          300: "#F79B84",
          400: "#FF7A59",
          500: "#F26444",
          600: "#F25036",
        },
        canvas: "#F7F9FC",
      },
      boxShadow: {
        bento:
          "0 10px 30px -10px rgba(15, 23, 42, 0.06), 0 2px 6px rgba(15, 23, 42, 0.03)",
        glass:
          "0 14px 34px -10px rgba(15, 23, 42, 0.10), 0 4px 10px rgba(15, 23, 42, 0.04)",
        coral: "0 10px 22px -6px rgba(242, 100, 68, 0.42)",
      },
      borderRadius: {
        "3xl": "24px",
        "4xl": "30px",
      },
    },
  },
  plugins: [],
};
