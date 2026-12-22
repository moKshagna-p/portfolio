import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  server: { host: true },
  output: "static",
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Geist",
      cssVariable: "--font-body",
      weights: ["400 500"],
      styles: ["normal"],
      subsets: ["latin"],
    },
  ],
});
