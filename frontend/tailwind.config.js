/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Warm white surfaces, near-black ink, restrained terracotta accent.
        brand: {
          50: "#f9eee8",
          100: "#f2ddd2",
          200: "#e7c3b2",
          300: "#d8a088",
          400: "#cd7d5e",
          500: "#c2603f",
          600: "#ad5235",
          700: "#8f442b",
          800: "#733823",
          900: "#26221e"
        },
        paper: {
          DEFAULT: "#f7f6f3",
          deep: "#efece5"
        },
        surface: "#ffffff",
        ink: {
          DEFAULT: "#1e1f1c",
          muted: "#5e6058",
          soft: "#7a7c72"
        },
        line: {
          DEFAULT: "#e8e5de",
          strong: "#d7d2c8"
        },
        clay: {
          50: "#fbf2ed",
          100: "#f6e3d9",
          200: "#eed1c2",
          300: "#e0b29c",
          400: "#d38a6b",
          500: "#c2603f",
          600: "#a94e31",
          700: "#8a3f28",
          800: "#6d3320"
        },
        moss: {
          50: "#f1f3f0",
          100: "#e3e8e3",
          500: "#5c6b62",
          700: "#46524a"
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
        card: "0 1px 2px rgba(30, 31, 28, 0.035), 0 18px 40px -34px rgba(30, 31, 28, 0.38)",
        lift: "0 2px 4px rgba(30, 31, 28, 0.05), 0 26px 48px -34px rgba(30, 31, 28, 0.42)",
        pop: "0 28px 80px -28px rgba(30, 31, 28, 0.3)",
        login: "0 1px 2px rgba(30, 31, 28, 0.04), 0 34px 90px -46px rgba(30, 31, 28, 0.36)",
        rail: "0 24px 60px -40px rgba(0, 0, 0, 0.65)"
      },
      borderRadius: {
        xl: "14px",
        "2xl": "18px",
        "3xl": "24px"
      },
      letterSpacing: {
        eyebrow: "0.16em"
      }
    }
  },
  plugins: []
};
