import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: { extend: { colors: { navy: "var(--navy)", ink: "var(--ink)", muted: "var(--muted)", line: "var(--line)", canvas: "var(--canvas)" } } },
  plugins: [],
};
export default config;
