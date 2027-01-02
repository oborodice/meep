import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { printedLines, printedUnder } from "../../audit/scripts/test/printed.ts";
import { repository } from "../../audit/scripts/test/repository.ts";
import { SETTINGS_FILE } from "../../working-rules/scripts/read-settings.ts";
import { OWN_SETTINGS, type Settings } from "../../audit/scripts/stack-settings.ts";
import * as project from "../../working-rules/scripts/project.ts";
import { main } from "./old-browsers.ts";
import { compat } from "./test/compat.ts";

const SELECTORS =
  "Selectors: an older browser drops the whole rule, with the selectors beside them";
const data = compat({
  css: { selectors: { open: "130" } },
  api: {
    Thing: {
      begin: "130",
      finish: "130",
      sync: "130",
      mark: "130",
      layer: "130",
      reach: "130",
      written: "130",
      late_event: "130",
      share: { "": "1", x_files_parameter: "130" },
    },
  },
});
vi.mock("../../working-rules/scripts/project.ts", { spy: true });

const SETTINGS = { servedFiles: "out", codeFolders: ["src"], oldestBrowsers: "docs/a.md" };
const FILES = {
  "docs/a.md": "- Safari 18 or later\n- Chrome 128 or later\n- Firefox 125 or later",
  "/data/package/data.json": JSON.stringify(data),
  "out/a.css": "a:open {} b:open { new-one: 1 }",
  "out/b.js":
    'a.addEventListener("late", b); a.finish(); a.begin(); a.sync(); a.share({ files: 1 })',
  "out/c.js": "a.begin(); a.mark; a.layer; a.reach()",
  "out/d.txt": "a.written()",
  "src/a.ts": "thing.begin()",
  "src/b.ts": "thing.begin(); thing.share({ files })",
  "src/c.ts": "thing.begin(); thing.files",
  "src/d.ts": "({\n  begin: 1,\n}); thing.begin(); thing.share()",
  "src/e.ts": "begin; files; late; function sync() {} interface A {\n files: B;\n}",
  "src/f.ts": "late; on('late')",
  "src/g.ts": "const mark = 1; interface B {\n  layer: A;\n}\nclass C {\n  reach() {}\n}",
  "src/a.test.ts": "thing.finish()",
  "lib/src/a.ts": "thing.finish()",
  "scripts/b.ts": "thing.finish()",
};

const listFiles = (folder: string) =>
  Object.keys(FILES).filter((path) => path.startsWith(`${folder}/`));

function run(args = ["/data"], settings: Settings = SETTINGS) {
  const { shell, readFile } = repository(FILES, { "npm pack": "x.tgz" });
  return { code: main(args, shell, readFile, () => settings, listFiles), ran: shell.ran };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("約束した版を挙げ、同じものは、初めの所と残りの数にまとめる", () => {
  expect(run().code).toBe(0);
  expect(printedLines()[0]).toBe("Compared with Safari 18, Chrome 128, Firefox 125");
  expect(printedUnder(SELECTORS)).toEqual([":open [Firefox 130] a:open and 1 more"]);
  expect(printedLines().at(-1)).toBe("CSS properties that the data doesn't know: new-one");
});

it("JavaScript の名前は、いくつのファイルにあっても1度だけ、それを書いたアプリのファイルと並べる", () => {
  run();
  expect(printedUnder("JavaScript, by name")).toEqual([
    ".begin [Firefox 130] src/a.ts, src/b.ts, src/c.ts and 1 more",
    ".finish [Firefox 130] (only in packages)",
    ".share({ files }) [Firefox 130] src/b.ts",
    "event late [Firefox 130] src/f.ts",
  ]);
});

it("アプリが自分の物にも付けている名前は、分けて1行にまとめる", () => {
  run();
  expect(printedLines()).toContain(
    "Names that the app gives to things of its own as well: .layer [Firefox 130]; .mark [Firefox 130]; .reach [Firefox 130]; .sync [Firefox 130]",
  );
});

it("表は、決めた版を取り寄せる。--data で、ほかの版にできる", () => {
  const fetched = (args?: string[]) => run(args).ran.find((line) => line.startsWith("npm pack"));
  expect(fetched()).toMatch(/browser-compat-data@\d+\.\d+\.\d+ .* \/data$/);
  expect(fetched(["/data", "--data", "9.9.9"])).toContain("browser-compat-data@9.9.9 ");
});

it.each([
  ["servedFiles", SETTINGS_FILE],
  ["oldestBrowsers", OWN_SETTINGS],
])(
  "プロジェクトが %s を決めていなければ、表を取り寄せる前に、それが何かと書く所を言って、失敗で終わる",
  (name, where) => {
    const { code, ran } = run(undefined, { ...SETTINGS, [name]: undefined });
    expect(code).toBe(1);
    expect(ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^${where} names no ${name}, the `)),
    );
  },
);

it("アプリのフォルダを決めていなければ、テストのほかの、どのフォルダのコードからも探す", () => {
  run(undefined, { ...SETTINGS, codeFolders: undefined });
  expect(printedUnder("JavaScript, by name")).toContain(
    ".finish [Firefox 130] out/b.js, lib/src/a.ts, scripts/b.ts",
  );
});

it("約束を書いた文書がなければ、表を取り寄せる前に、失敗で終わる", () => {
  const { shell, readFile } = repository({});
  expect(main(["/data"], shell, readFile, () => SETTINGS, listFiles)).toBe(1);
  expect(shell.ran).toEqual([]);
});

it("ビルドがなければ、表を取り寄せる前に、失敗で終わる", () => {
  const { shell, readFile } = repository(FILES);
  expect(
    main(
      ["/data"],
      shell,
      readFile,
      () => SETTINGS,
      () => [],
    ),
  ).toBe(1);
  expect(shell.ran).toEqual([]);
});

describe("読むパッケージが、プロジェクトに", () => {
  const without = async (gone: string, error: Error) => {
    const { fromProject: real } = await vi.importActual<typeof project>(
      "../../working-rules/scripts/project.ts",
    );
    vi.spyOn(project, "fromProject").mockImplementation((name) => {
      if (name === gone) throw error;
      return real(name);
    });
  };

  it("なければ、CSS は比べなかったと言って、JavaScript は比べる", async () => {
    await without("svelte/compiler", new project.NoPackage("no svelte"));
    expect(run().code).toBe(0);
    expect(printedLines()[0]).toBe("CSS not compared: no svelte");
    expect(
      printedLines().filter((line) => /^(Selectors|At-rules|CSS properties)/.test(line)),
    ).toEqual([]);
    expect(printedUnder("JavaScript, by name")).not.toEqual([]);
  });

  it("typescript がなければ、CSS だけを比べず、表も取り寄せずに、わけを言って失敗する", async () => {
    await without("typescript", new project.NoPackage("no typescript"));
    const { shell, readFile } = repository(FILES);
    expect(main(["/data"], shell, readFile, () => SETTINGS, listFiles)).toBe(1);
    expect(shell.ran.filter((command) => command.startsWith("npm"))).toEqual([]);
    expect(console.log).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith("no typescript");
  });

  it("あっても、読むのに失敗したら、比べなかったことにせず、失敗で終わる", async () => {
    await without("svelte/compiler", new Error("bad CSS"));
    expect(run().code).toBe(1);
  });
});

it.each([[[]], [["a", "b"]], [["a", "--other"]]])(
  "引数が %j なら、使い方を出して止まる",
  (args) => {
    expect(main(args, fakeShell([]))).toBe(WRONG_ARGS);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage:"));
  },
);
