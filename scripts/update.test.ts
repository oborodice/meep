import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeShell } from "./test/fake-shell.ts";
import { main } from "./update.ts";

const DESCRIBE = "git describe --tags --always";
const HEAD = "git rev-parse HEAD";
const FIND_MISE = "mise --version";
const STATUS = "git --no-optional-locks status --porcelain --untracked-files=normal";
const FETCH = "git fetch --tags";
const FIND_TAG = "git show-ref --verify --quiet refs/tags/v0.3.0";
const CHECKOUT = "git -c advice.detachedHead=false checkout refs/tags/v0.3.0";
const INSTALL_NODE = "mise install";
const INSTALL_PACKAGES = "mise exec -- npm ci";
const DEPLOY = "mise exec -- npm run deploy";
const STEPS = [
  HEAD,
  DESCRIBE,
  FIND_MISE,
  STATUS,
  FETCH,
  FIND_TAG,
  CHECKOUT,
  STATUS,
  INSTALL_NODE,
  INSTALL_PACKAGES,
  DEPLOY,
];
const AGAIN = "npm run update -- v0.3.0";

// v0.2.0 にいるクローン
const fake = (fails: string[] = [], outputs: Record<string, string | string[]> = {}) =>
  fakeShell(fails, { [HEAD]: "old", [DESCRIBE]: "v0.2.0", ...outputs });
const printed = () =>
  vi
    .mocked(console.error)
    .mock.calls.map((call) => call.join(" "))
    .join("\n");

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("リリースへの更新", () => {
  it("リリースを取り出し、その版の Node.js とパッケージを入れてから、新しい Node.js でデプロイする", () => {
    const shell = fake();
    expect(main(["v0.3.0"], shell)).toBe(0);
    expect(shell.ran).toEqual(STEPS);
    expect(printed()).toBe("");
  });

  it("取り出したら、まだデプロイしていないことを出す(その後に Ctrl-C で止めても分かるように)", () => {
    main(["v0.3.0"], fake());
    expect(console.log).toHaveBeenCalledWith(
      "v0.3.0 is checked out (it was v0.2.0), but not deployed yet.",
    );
  });
});

describe("途中で止まったとき", () => {
  it.each([...new Set(STEPS)])("%s が失敗すれば、その先へ進まず、1 で終わる", (step) => {
    const shell = fake([step]);
    expect(main(["v0.3.0"], shell)).toBe(1);
    // 取り出しまでに止まれば、どこにいるかを、もう一度聞く。取り出しが失敗しても、残ったファイルは確かめる
    const upTo = STEPS.slice(0, STEPS.indexOf(step) + (step === CHECKOUT ? 2 : 1));
    const asked = upTo.includes(FIND_MISE) && !upTo.includes(INSTALL_NODE) ? [HEAD, DESCRIBE] : [];
    expect(shell.ran).toEqual([...upTo, ...asked]);
  });

  it.each([FIND_MISE, STATUS, FETCH, FIND_TAG, CHECKOUT])(
    "%s が失敗すれば、元のリリースのままで、デプロイもしていないと伝える",
    (step) => {
      main(["v0.3.0"], fake([step]));
      expect(printed()).toContain("The clone is still at v0.2.0, and nothing was deployed.");
      expect(console.log).not.toHaveBeenCalled();
    },
  );

  it("取り出した後で git checkout が失敗で終われば、新しいリリースにいることと、打ち直すコマンドを伝える", () => {
    main(
      ["v0.3.0"],
      fake([CHECKOUT], { [HEAD]: ["old", "new"], [DESCRIBE]: ["v0.2.0", "v0.3.0"] }),
    );
    expect(printed()).toContain(`Failed: ${CHECKOUT}`);
    expect(printed()).toContain("now at v0.3.0 (it was v0.2.0), but nothing was deployed.");
    expect(printed()).toContain(`run:\n  mise install\n  ${AGAIN}`);
  });

  it("git checkout が 0 で終わっても、リリースと合わないファイルがあれば、デプロイせずに止まり、片付け方を伝える", () => {
    const shell = fake([], {
      [HEAD]: ["old", "new"],
      [DESCRIBE]: ["v0.2.0", "v0.3.0"],
      [STATUS]: ["", "?? old.ts"],
    });
    expect(main(["v0.3.0"], shell)).toBe(1);
    expect(shell.ran).not.toContain(INSTALL_NODE);
    expect(printed()).not.toContain("Failed:");
    expect(printed()).toContain("Some files don't fit the release that is checked out.");
    expect(printed()).toContain("fix its cause first");
    expect(printed()).toContain(
      '"git status -u" lists the files, and "git stash -u" sets them aside',
    );
    expect(printed()).toContain("now at v0.3.0 (it was v0.2.0), but nothing was deployed.");
  });

  it("git checkout が途中で止まれば、元のリリースのままでも、ファイルが合わないことと、片付け方を伝える", () => {
    main(["v0.3.0"], fake([CHECKOUT], { [STATUS]: ["", " M docs/INSTALL.md"] }));
    expect(printed()).toContain(`Failed: ${CHECKOUT}`);
    expect(printed()).toContain("Some files don't fit the release that is checked out.");
    expect(printed()).toContain('"git stash -u" sets them aside');
    expect(printed()).toContain("The clone is still at v0.2.0, and nothing was deployed.");
  });

  it("git checkout が何も変えずに失敗すれば、ファイルが合わないとは言わない", () => {
    main(["v0.3.0"], fake([CHECKOUT]));
    expect(printed()).not.toContain("git stash -u");
  });

  it("取り出した後の状態を git に聞けなければ、デプロイせずに止まる", () => {
    const shell = fake();
    const read = (command: string, args: string[]) => {
      if (shell.ran.includes(CHECKOUT)) throw new Error("fatal: index file corrupt");
      return shell.read(command, args);
    };
    expect(main(["v0.3.0"], { ...shell, read })).toBe(1);
    expect(shell.ran).not.toContain(INSTALL_NODE);
    expect(printed()).toContain(
      "Whether the files fit the release isn't known: fatal: index file corrupt",
    );
  });

  it("取り出しが失敗し、どのリリースにいるかも git に聞けなければ、元のリリースのままだとは言わない", () => {
    const shell = fake([CHECKOUT]);
    const read = (command: string, args: string[]) => {
      if (shell.ran.includes(CHECKOUT)) throw new Error("fatal: not a git repository");
      return shell.read(command, args);
    };
    main(["v0.3.0"], { ...shell, read });
    expect(printed()).toContain(`Failed: ${CHECKOUT}`);
    expect(printed()).toContain("no longer known to be at v0.2.0, but nothing was deployed.");
  });

  it("取ってきたタグで今のコミットの名前が変わっても、動いていなければ、元のままだと伝える", () => {
    main(["v0.3.0"], fake([FIND_TAG], { [DESCRIBE]: ["v0.2.0-1-gabc", "v0.2.1"] }));
    expect(printed()).toContain("The clone is still at v0.2.0-1-gabc, and nothing was deployed.");
  });

  it("mise がなければ、入れ方を伝える", () => {
    main(["v0.3.0"], fake([FIND_MISE]));
    expect(printed()).toContain("https://mise.jdx.dev");
  });

  it("手元に変更が残っていれば、それを挙げて、何も変えずに止まる", () => {
    const shell = fake([], { [STATUS]: " M app.config.ts\n?? notes.txt" });
    expect(main(["v0.3.0"], shell)).toBe(1);
    expect(shell.ran).toEqual([HEAD, DESCRIBE, FIND_MISE, STATUS, HEAD, DESCRIBE]);
    expect(printed()).toContain(" M app.config.ts\n?? notes.txt");
  });

  it("タグがなければ、その名前と、リリースの一覧の場所を伝える", () => {
    main(["v0.3.0"], fake([FIND_TAG]));
    expect(printed()).toContain("no release tagged v0.3.0");
    expect(printed()).toContain("https://github.com/oborodice/meep/releases");
  });

  it("Node.js を入れられなければ、mise install から打ち直すように伝える(npm が動かないことがあるため)", () => {
    main(["v0.3.0"], fake([INSTALL_NODE]));
    expect(printed()).toContain("v0.3.0 is checked out, but nothing was deployed.");
    expect(printed()).toContain(`run:\n  mise install\n  ${AGAIN}`);
  });

  it("パッケージを入れられなければ、デプロイしていないことと、打ち直すコマンドを伝える", () => {
    main(["v0.3.0"], fake([INSTALL_PACKAGES]));
    expect(printed()).toContain("v0.3.0 is checked out, but nothing was deployed.");
    expect(printed()).toContain(`run:\n  ${AGAIN}`);
  });

  it("デプロイが落ちれば、どこまで進んだかの見分け方と、打ち直すコマンドを伝える", () => {
    main(["v0.3.0"], fake([DEPLOY]));
    expect(printed()).not.toContain("nothing was deployed");
    expect(printed()).toContain(`Unless "cf deploy" had finished, your Meep still runs`);
    expect(printed()).toContain(`run:\n  ${AGAIN}`);
  });
});

describe("引数", () => {
  it.each([[[]], [["v0.2.0", "v0.3.0"]], [["--latest"]]])(
    "%j なら、何も動かさずに、使い方を出して 2 で終わる",
    (args) => {
      const shell = fake();
      expect(main(args, shell)).toBe(2);
      expect(shell.ran).toEqual([]);
      expect(printed()).toContain("usage: npm run update");
    },
  );
});
