import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function podGutsPwa() {
  const imports = new Map();
  const collectImports = {
    name: "pod-guts-shell-imports",
    apply: "build",
    generateBundle(_options, bundle) {
      if (this.environment.name !== "client") return;
      for (const file of Object.values(bundle)) {
        if (file.type === "chunk") {
          imports.set("/" + file.fileName, file.imports.map(name => "/" + name));
        }
      }
    },
  };

  return {
    name: "pod-guts-offline-shell",
    hooks: {
      "astro:config:setup"({ updateConfig }) {
        updateConfig({ vite: { plugins: [collectImports] } });
      },
      "astro:build:done"({ dir, assets }) {
        // Astro can inline entries after Vite runs. Follow the imports in the
        // final New Tab document, leaving the inspection-only highlighter lazy.
        const index = fileURLToPath(assets.get("/")?.[0] ?? new URL("index.html", dir));
        const output = dirname(index);
        const html = readFileSync(index, "utf8");
        const files = new Set(["/", "/manifest.webmanifest", "/pod-guts.png"]);

        function include(url) {
          if (files.has(url)) return;
          files.add(url);
          for (const dependency of imports.get(url) ?? []) include(dependency);
        }

        for (const match of html.matchAll(/(?:component-url|renderer-url|href|src)="(\/_astro\/[^"]+)"/g)) {
          include(match[1]);
        }
        for (const name of readdirSync(join(output, "_astro"))) {
          if (name.endsWith(".woff2")) include("/_astro/" + name);
        }
        for (const directory of ["icons", "scene"]) {
          for (const file of readdirSync(join(output, directory))) include("/" + directory + "/" + file);
        }

        const template = readFileSync(new URL("./sw-template.js", import.meta.url), "utf8");
        const hash = createHash("sha256").update(template);
        const paths = [...files].sort();
        for (const path of paths) {
          hash.update(path).update(path === "/" ? html : readFileSync(join(output, path)));
        }
        const script = template
          .replace("__BUILD_ID__", hash.digest("hex").slice(0, 16))
          .replace("__SHELL_FILES__", JSON.stringify(paths));
        writeFileSync(join(output, "sw.js"), script);
      },
    },
  };
}
