import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  server: { host: true },
  output: "static",
  fonts: [
    {
      // The Square cut: its dots and full stops are pixels, like the name.
      provider: fontProviders.local(),
      name: "Geist Serif Square",
      cssVariable: "--font-body",
      fallbacks: ["Georgia", "serif"],
      options: {
        variants: [{ src: ["./src/assets/fonts/GeistSerif-Square.woff2"], weight: 400, style: "normal" }],
      },
    },
  ],
});
