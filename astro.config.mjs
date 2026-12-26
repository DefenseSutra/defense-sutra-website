import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://defencesutra.com",
  output: "static",
  trailingSlash: "always",
  build: {
    format: "directory"
  }
});
