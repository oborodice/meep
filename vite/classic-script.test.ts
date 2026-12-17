import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { bundleClassicScript, classicScript } from "./classic-script.ts";

// 取り込みのある TS を、試しにまとめる元にする
let entry: string;

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), "classic-script-"));
  await writeFile(join(dir, "value.ts"), `export const VALUE: string = "from-other-file";\n`);
  entry = join(dir, "entry.ts");
  await writeFile(entry, `import { VALUE } from "./value";\n(globalThis as any).result = VALUE;\n`);
});

describe("bundleClassicScript", () => {
  it("取り込みも外へ出すものも残さない、1つの普通のスクリプトにまとめる(モジュールでなくても動くように)", async () => {
    const code = await bundleClassicScript(entry);
    expect(code).not.toMatch(/\bimport\b|\bexport\b/);
    const context: { result?: string } = {};
    runInNewContext(code, context);
    expect(context.result).toBe("from-other-file");
  });
});

describe("classicScript", () => {
  it("画面のビルドでは、決まった名前のファイルとして出す", async () => {
    const emitted: { fileName?: string; source?: string }[] = [];
    const plugin = classicScript("x.js", entry);
    const generateBundle = plugin.generateBundle as (this: unknown) => Promise<void>;
    await generateBundle.call({
      emitFile: (file: { fileName: string; source: string }) => emitted.push(file),
    });
    expect(emitted).toEqual([
      { type: "asset", fileName: "x.js", source: await bundleClassicScript(entry) },
    ]);
  });

  it("開発用のサーバでは、/決まった名前 で JS として返す", async () => {
    let path: string | undefined;
    let handler:
      | ((req: unknown, res: unknown, next: (error?: unknown) => void) => void)
      | undefined;
    const plugin = classicScript("x.js", entry);
    const configureServer = plugin.configureServer as (server: unknown) => void;
    configureServer({
      middlewares: { use: (p: string, h: typeof handler) => ((path = p), (handler = h)) },
    });
    expect(path).toBe("/x.js");

    const headers = new Map<string, string>();
    const body = await new Promise<string>((resolve, reject) =>
      handler!(
        {},
        { setHeader: (k: string, v: string) => headers.set(k, v), end: resolve },
        reject,
      ),
    );
    expect(headers.get("content-type")).toBe("text/javascript");
    expect(body).toBe(await bundleClassicScript(entry));
  });

  it("開発用のサーバで、まとめるのに失敗したら、エラーとして次に渡す(返事をせずに止まらないように)", async () => {
    let handler:
      | ((req: unknown, res: unknown, next: (error?: unknown) => void) => void)
      | undefined;
    const plugin = classicScript("x.js", join(tmpdir(), "no-such-entry.ts"));
    const configureServer = plugin.configureServer as (server: unknown) => void;
    configureServer({ middlewares: { use: (_: string, h: typeof handler) => (handler = h) } });
    const error = await new Promise((resolve) => handler!({}, {}, resolve));
    expect(error).toBeInstanceOf(Error);
  });

  it("index.html の head の終わりに、待たせる形で読む行を足す(画面の JS より前に動くように。async 等を付けない)", () => {
    const transformIndexHtml = classicScript("x.js", entry).transformIndexHtml as () => unknown;
    expect(transformIndexHtml()).toEqual([
      { tag: "script", attrs: { src: "/x.js" }, injectTo: "head" },
    ]);
  });

  it("画面にだけ出し、Worker のビルドには出さない", () => {
    const { applyToEnvironment } = classicScript("x.js", entry);
    const apply = applyToEnvironment as (environment: { name: string }) => boolean;
    expect(apply({ name: "client" })).toBe(true);
    expect(apply({ name: "meep" })).toBe(false);
  });
});
