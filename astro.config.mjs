import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { podGutsPwa } from "./scripts/pwa.mjs";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "server",
  adapter: cloudflare({ imageService: "compile" }),
  session: false,
  integrations: [react(), podGutsPwa()],
  vite: {
    plugins: [tailwindcss()],
  },
});
