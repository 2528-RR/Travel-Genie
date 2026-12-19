import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import fs from "node:fs";
import { createHash } from "node:crypto";
export default defineConfig({
  root: "web",
  build: { target: "es2020" },
  plugins: [
    react(),
    tailwind(),
    {
      name: "precache-build-assets",
      closeBundle() {
        const path = "web/dist/sw.js";
        if (!fs.existsSync(path)) return;
        const files = fs
          .readdirSync("web/dist/assets")
          .filter((x) => /\.(js|css)$/.test(x))
          .map((x) => "/assets/" + x);
        const html = "web/dist/index.html";
        const hints = files
          .filter((x) => x.startsWith("/assets/Map-"))
          .map((x) =>
            x.endsWith(".js")
              ? '<link rel="modulepreload" crossorigin href="' + x + '">'
              : '<link rel="preload" as="style" crossorigin href="' + x + '">',
          )
          .join("");
        fs.writeFileSync(
          html,
          fs.readFileSync(html, "utf8").replace("</head>", hints + "</head>"),
        );
        const version =
          "tg-" +
          createHash("sha256")
            .update(JSON.stringify(files))
            .digest("hex")
            .slice(0, 16);
        fs.writeFileSync(
          path,
          fs
            .readFileSync("web/public/sw.js", "utf8")
            .replace("tg-local-1", version)
            .replace(
              "/*build-assets*/",
              JSON.stringify(files).slice(1, -1) + ",",
            ),
        );
      },
    },
  ],
  server: { proxy: { "/v1": "http://127.0.0.1:4317" } },
});
