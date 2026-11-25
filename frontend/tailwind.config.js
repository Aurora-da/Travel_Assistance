/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // White-first palette: near-black ink, cool hairlines, one blue accent.
        brand: {
          50: "#eef4ff",
          100: "#dbe7ff",
          200: "#bed3ff",
          300: "#93b4fd",
          400: "#6a94fa",
          500: "#3f74f5",
          600: "#2558e6",
          700: "#1d46c9",
          800: "#1c3ba3",
          900: "#1b3480"
        },
        paper: {
          DEFAULT: "#f7f8fa",
          deep: "#eef0f4"
        },
        surface: "#ffffff",
        ink: {
          DEFAULT: "#0f172a",
          muted: "#5b6475",
          soft: "#6e7788"
        },
        line: {
          DEFAULT: "#e7e9ee",
          strong: "#d5d9e1"
        },
        clay: {
          50: "#fdf6ee",
          100: "#f8e8d5",
          500: "#c2703b",
          600: "#a35a2c",
          700: "#82471f"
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
        card: "0 1px 2px rgba(15, 23, 42, 0.04), 0 16px 36px -30px rgba(15, 23, 42, 0.35)",
        lift: "0 2px 4px rgba(15, 23, 42, 0.05), 0 22px 40px -30px rgba(15, 23, 42, 0.4)",
        pop: "0 24px 70px -24px rgba(15, 23, 42, 0.28)",
        login: "0 1px 2px rgba(15, 23, 42, 0.04), 0 30px 80px -40px rgba(15, 23, 42, 0.3)"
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
