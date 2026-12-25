import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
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
  integrations: [react(), scriptPolicy()],
  vite: {
    plugins: [tailwindcss()],
  },
});
