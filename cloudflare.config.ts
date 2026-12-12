import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "podguts",
    compatibilityDate: "2026-08-04",
    domains: ["podguts.com"],
    workersDev: true,
  },
});
