import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, type Rolldown } from "vite";
import { expect, it, onTestFinished } from "vitest";
import { preloadApp } from "./preload-app.ts";

it("入口が動いてから読み込むファイルと、それが取り込むファイルも、index.html で先に取りに行く。使うときにだけ読み込むものと、Vite がもう書いたものは足さない", async () => {
  const root = await mkdtemp(join(tmpdir(), "preload-app-"));
  onTestFinished(() => rm(root, { recursive: true }));
  const files = {
    "index.html": `<head></head><script type="module" src="/main.js"></script>`,
    "main.js": `import "./both.js"; import("./start.js");`,
    "start.js": `import "./both.js"; import "./part.js"; import("./viewer.js");`,
    "part.js": `import "./deep.js"; console.log("part");`,
    "deep.js": `console.log("deep");`,
    "both.js": `console.log("both");`,
    "viewer.js": `import "./part.js"; console.log("viewer");`,
  };
  for (const [name, text] of Object.entries(files)) await writeFile(join(root, name), text);

  const { output } = (await build({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [preloadApp()],
    build: {
      write: false,
      modulePreload: { polyfill: false },
      rolldownOptions: {
        output: {
          // ファイルごとに分け(取り込む先を、取り込む側より先に挙げる)、中身から決まる部分のない名前にする
          codeSplitting: {
            groups: ["both", "deep", "part"].map((name) => ({ name, test: `${name}.js` })),
          },
          entryFileNames: "[name].js",
          chunkFileNames: "[name].js",
        },
      },
    },
  })) as Rolldown.RolldownOutput;
  const html = output.find(({ fileName }) => fileName === "index.html");
  const links = String((html as Rolldown.OutputAsset).source).matchAll(
    /<link rel="modulepreload" crossorigin href="([^"]+)">/g,
  );
  expect([...links].map(([, href]) => href).toSorted()).toEqual([
    "/both.js",
    "/deep.js",
    "/part.js",
    "/start.js",
  ]);
});
