import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, fontProviders } from "astro/config";
import scriptPolicy from "./src/integrations/script-policy";

export default defineConfig({
  site: "https://admingod.ch",
  output: "static",
  build: {
    // The styles are 12 KB compressed. Inside the page they arrive with it;
    // as files they held up the first paint by another round trip.
    inlineStylesheets: "always",
  },
  devToolbar: {
    enabled: false,
  },
  // Served from this site, all weights in one 29 KB file. Until it has
  // arrived, a system font shows that is scaled to take up the same space.
  fonts: [
    {
      name: "Instrument Sans",
      cssVariable: "--font-instrument-sans",
      provider: fontProviders.local(),
      fallbacks: ["Segoe UI", "sans-serif"],
      options: {
        variants: [
          {
            src: [
              "@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2",
            ],
            weight: "400 700",
            style: "normal",
          },
        ],
      },
    },
  ],
  integrations: [react(), scriptPolicy()],
  vite: {
    plugins: [tailwindcss()],
  },
});
