/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f0f6f1",
          100: "#dbeadf",
          200: "#bbd4c3",
          300: "#93b8a1",
          400: "#6b9a7d",
          500: "#4a7f5d",
          600: "#386a4a",
          700: "#2a5439",
          800: "#1e3f2b",
          900: "#152e1f"
        },
        paper: {
          DEFAULT: "#f5f1e8",
          deep: "#ece6d9"
        },
        surface: "#fffcf7",
        ink: {
          DEFAULT: "#1c2721",
          muted: "#58685d",
          soft: "#85938a"
        },
        line: {
          DEFAULT: "#e3dcce",
          strong: "#cfc6b5"
        },
        clay: {
          50: "#faf0e8",
          100: "#f2dfd0",
          500: "#b4623a",
          600: "#9a4f2c",
          700: "#7c3f23"
        }
      },
      fontFamily: {
        sans: [
          "Noto Sans SC",
          "PingFang SC",
          "Microsoft YaHei",
          "Segoe UI",
          "system-ui",
          "sans-serif"
        ],
        display: [
          "Noto Serif SC",
          "Songti SC",
          "Source Han Serif SC",
          "STSong",
          "serif"
        ]
      },
      boxShadow: {
        card: "0 1px 2px rgba(28, 39, 33, 0.04), 0 16px 36px -30px rgba(28, 39, 33, 0.45)",
        lift: "0 2px 4px rgba(28, 39, 33, 0.05), 0 22px 40px -30px rgba(28, 39, 33, 0.5)",
        pop: "0 24px 70px -24px rgba(21, 46, 31, 0.45)"
      },
      borderRadius: {
        xl: "14px",
        "2xl": "18px"
      },
      letterSpacing: {
        eyebrow: "0.16em"
      }
    }
  },
  plugins: []
};
