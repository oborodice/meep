import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { MINUTE_MS } from "#shared/time";
import {
  addCategory,
  cardOf,
  cardWithBody,
  categoryNameField,
  checkPort,
  composerField,
  edit,
  goTo,
  notices,
  openMenu,
  openQuietTab,
  openTab,
  passphraseField,
  prepareOn,
  reloadWithServiceWorker,
  restoreButton,
  sendMemos,
  shown,
  signIn,
  startBrowser,
  startServer,
  submitPassphrase,
  trashButton,
  undoButton,
  untilShown,
  update,
} from "./app.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { answerWith, intercept } from "./failures.ts";
import { openSmallPage, startSmallServer } from "./test/small-page.ts";

vi.mock("node:child_process", { spy: true });
const { spawn: realSpawn } =
  await vi.importActual<typeof import("node:child_process")>("node:child_process");

describe("サーバを出す", () => {
  // vite の代わりに、code を動かす
  const runInstead = (code: string) =>
    vi.mocked(spawn).mockImplementationOnce(() => realSpawn(process.execPath, ["-e", code]));
  // 空いているポート
  async function freePort(): Promise<number> {
    const server = await startSmallServer();
    server.close();
    return server.port;
  }
  const serveOn = (port: number) =>
    `require("node:http").createServer((_, response) => response.end()).listen(${port}, "localhost")`;

  it.each([
    ["ビルドしたアプリ", {}, "preview"],
    ["開発用のもの", { dev: true }, "dev"],
  ])("%sを出し、応えるようになったら返し、stop で止まる", async (_, options, command) => {
    const port = await freePort();
    runInstead(`setTimeout(() => ${serveOn(port)}, 300)`);
    const server = await startServer(port, options);
    expect(vi.mocked(spawn).mock.lastCall?.[1]).toContain(command);
    expect((await fetch(server.url)).ok).toBe(true);
    await server.stop();
    await expect(fetch(server.url)).rejects.toThrow();
  });

  it("開発用のものも、sendMemos が送る名前(a)で動かす", async () => {
    const port = await freePort();
    runInstead(serveOn(port));
    const server = await startServer(port, { dev: true });
    expect(vi.mocked(spawn).mock.lastCall?.[2].env).toMatchObject({ MEEP_BUILD_ID: "a" });
    await server.stop();
  });

  it.each([
    ["アプリではないサーバ", "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n", "it is taken"],
    [
      "動いていない所へ送るサーバ",
      "HTTP/1.1 302 Found\r\nLocation: http://localhost:0/\r\nContent-Length: 0\r\n\r\n",
      "it is taken",
    ],
    ["HTTP で答えないもの", "SSH-2.0-other\r\n", ""],
    ["何も答えないもの", undefined, "it is taken"],
  ])("ポートで%sが動いていれば、相手にせず、投げる", async (_, answer, reason) => {
    const other = createServer((socket) =>
      socket.once("data", () => answer !== undefined && socket.end(answer)),
    );
    await new Promise<void>((resolve) => other.listen(0, "localhost", resolve));
    onTestFinished(() => void other.close());
    const { port } = other.address() as AddressInfo;
    await expect(startServer(port)).rejects.toThrow(`Choose another port than ${port}: ${reason}`);
    expect(spawn).not.toHaveBeenCalled();
  });

  it("localhost のどのアドレスにもつながらないポートは、空いているとみなす", async () => {
    const failures = ["EAFNOSUPPORT", "ECONNREFUSED"].map((code) =>
      Object.assign(new Error(code), { code }),
    );
    const cause = Object.assign(new AggregateError(failures), { code: "EAFNOSUPPORT" });
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed", { cause })));
    await expect(checkPort(4500)).resolves.toBeUndefined();
  });

  it.each([
    [0, "the system would pick another"],
    [6000, "bad port"],
    [65_536, "Invalid URL"],
  ])("使えないポート(%i)なら、サーバを出さずに、理由を付けて投げる", async (port, reason) => {
    await expect(startServer(port)).rejects.toThrow(`Choose another port than ${port}: ${reason}`);
    expect(spawn).not.toHaveBeenCalled();
  });

  it("使えないポートなら、手元のデータを消さずに投げる。使えるなら、消してからビルドする", async () => {
    const shell = fakeShell([]);
    await expect(prepareOn(6000, shell)).rejects.toThrow("6000: bad port");
    expect(shell.ran).toEqual([]);
    await prepareOn(await freePort(), shell);
    expect(shell.ran[0]).toBe("rm -rf .cloudflare/state");
  });

  it("出したものが応えないまま終わったら、待ち続けずに投げる", async () => {
    const port = await freePort();
    runInstead("process.exit(1)");
    await expect(startServer(port)).rejects.toThrow(`The server on port ${port} stopped`);
  });

  it.each([
    ["渡さなければ、手元のもの", {}, "local"],
    ["渡せば、それ", { passphrase: "長い 合言葉" }, "長い 合言葉"],
  ])("サーバのパスフレーズは、%s", async (_, options, passphrase) => {
    const port = await freePort();
    runInstead(serveOn(port));
    const server = await startServer(port, options);
    expect(vi.mocked(spawn).mock.lastCall?.[2].env).toMatchObject({ PASSPHRASE: passphrase });
    await server.stop();
  });

  it("決めた時間を過ぎたら、スクリプトごと終わらせる", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const port = await freePort();
    runInstead(serveOn(port));
    const server = await startServer(port, { minutes: 10 / MINUTE_MS });
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/^Stopped after/));
    await server.stop();
  });
});

describe("画面とサーバを使う", () => {
  let page: Awaited<ReturnType<typeof openSmallPage>>;
  beforeAll(async () => {
    page = await openSmallPage();
  });
  afterAll(() => page?.close());
  beforeEach(async () => {
    await page.show("");
    page.server.received.length = 0;
  });

  const sent = () => page.server.received.map(({ body }) => JSON.parse(body));

  it("新しいメモは、足りない項目を補い、前のものほど新しい時刻で、今の版の印を付けて送り、その ID を返す", async () => {
    const ids = await sendMemos(page.tab, [{ body: "1つ目" }, { body: "2つ目" }]);
    const [first, second] = sent();
    expect(page.server.received.map(({ method, url }) => `${method} ${url}`)).toEqual(
      ids.map((id) => `PATCH /api/app/memos/${id}`),
    );
    expect(page.server.received[0].headers).toMatchObject({ "x-meep-build": "a" });
    expect(first).toMatchObject({ body: "1つ目", trashedAt: null, categoryId: null, images: [] });
    expect(first.changed).toEqual(["body", "updatedAt"]);
    expect(first.updatedAt).toBe(first.createdAt);
    expect(second.createdAt).toBe(first.createdAt - MINUTE_MS);
    expect(second.changeToken).not.toBe(first.changeToken);
  });

  it("ID を渡すと、そのメモの、渡した項目だけを変えたことにする。版の印も選べる", async () => {
    const memo = { id: "m1", trashedAt: 5, createdAt: 3, updatedAt: 4 };
    expect(await sendMemos(page.tab, [memo], "b")).toEqual(["m1"]);
    expect(page.server.received[0].headers).toMatchObject({ "x-meep-build": "b" });
    const [{ changed, ...fields }] = sent();
    expect(changed).toEqual(["trashedAt", "createdAt", "updatedAt"]);
    expect(fields).toMatchObject({ trashedAt: 5, createdAt: 3, updatedAt: 4 });
  });

  it("サーバが断ったら、理由と一緒に投げる", async () => {
    Object.assign(page.server.answer, { status: 409, body: "Outdated" });
    onTestFinished(() => void Object.assign(page.server.answer, { status: 200, body: "{}" }));
    await expect(sendMemos(page.tab, [{ body: "古い" }])).rejects.toThrow("409 Outdated");
  });

  describe("サインイン", () => {
    // ほかの所(いつも断られない「/」)にも頼んでからサインインし、断られなければ、少ししてからメモを書く欄を出す画面
    beforeEach(() =>
      page.show(`
        <input id="passphrase" aria-label="パスフレーズ">
        <button onclick="
          const body = JSON.stringify({ passphrase: passphrase.value });
          fetch('/')
            .then(() => fetch('/api/app/auth/sign-in', { method: 'POST', body }))
            .then(({ ok }) => ok && setTimeout(() => (field.hidden = false), 100));
        ">サインイン</button>
        <textarea id="field" aria-label="メモを入力" hidden></textarea>`),
    );

    it("手元のパスフレーズを送り、メモを書く欄が出るまで待つ", async () => {
      await signIn(page.tab);
      expect(sent()).toEqual([{ passphrase: "local" }]);
      expect(await page.tab.locator("#field").isVisible()).toBe(true);
    });

    it("ほかのパスフレーズのサーバには、渡したものを送る", async () => {
      await signIn(page.tab, "違うもの");
      expect(sent()).toEqual([{ passphrase: "違うもの" }]);
    });

    it("断られたら、欄を待たずに、番号と、待つ秒数の入った理由で投げる", async () => {
      const headers = { "retry-after": "840" };
      onTestFinished(await answerWith(page.device, "**/auth/sign-in", 429, headers));
      await expect(signIn(page.tab)).rejects.toThrow(/^Not signed in: 429\. .* wait 840 seconds/);
    });

    it("前に送った違うパスフレーズが後から断られても、自分のものと取り違えない", async () => {
      const signInSent = Promise.withResolvers<void>();
      const wrongRefused = Promise.withResolvers<void>();
      const stop = await intercept(page.device, "**/auth/sign-in", async (route) => {
        if (route.request().postDataJSON().passphrase === "違う") {
          await signInSent.promise;
          await route.fulfill({ status: 401, body: "{}" });
          wrongRefused.resolve();
        } else {
          signInSent.resolve();
          await wrongRefused.promise;
          await route.fulfill({ status: 200, body: "{}" });
        }
      });
      onTestFinished(stop);
      await submitPassphrase(page.tab, "違う");
      await signIn(page.tab);
      expect(await page.tab.locator("#field").isVisible()).toBe(true);
    });

    it("欄が見つからなければ、その名前の入った理由で投げる", async () => {
      const empty = await openTab(page.device, page.server.url);
      onTestFinished(() => empty.close());
      empty.setDefaultTimeout(300);
      await expect(signIn(empty)).rejects.toThrow("パスフレーズ");
    });
  });

  const card = (body: string) =>
    `<article data-memo-id="${body}の ID"><textarea aria-label="メモ">${body}</textarea></article>`;

  it("本文が合うカードだけを直して、離れる。まだなければ、出るのを待つ", async () => {
    await page.show(card("届くメモの続き"));
    const edited = edit(page.tab, "届くメモ", "直した");
    await page.show(card("届くメモの続き") + card("届くメモ"));
    await edited;
    expect(await shown(page.tab)).toEqual(["届くメモの続き", "直した"]);
    expect(await page.tab.evaluate(() => document.activeElement?.localName)).toBe("body");
  });

  it("本文で選んだカードは、本文が変わり、上に別のカードが増えても、同じものを指す", async () => {
    await page.show(card("牛乳"));
    const chosen = await cardWithBody(page.tab, "牛乳");
    await chosen.locator("textarea").fill("牛乳と卵");
    await page.tab.evaluate(
      (html) => document.querySelector("main")!.insertAdjacentHTML("afterbegin", html),
      card("新しいメモ"),
    );
    expect(await chosen.getAttribute("data-memo-id")).toBe("牛乳の ID");
  });

  it("直すカードがいつまでも出なければ、あきらめて投げる", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    const edited = edit(page.tab, "来ないメモ", "直した");
    vi.setSystemTime(Date.now() + MINUTE_MS);
    await expect(edited).rejects.toThrow('No memo "来ないメモ" on the screen');
  });

  // メモの名前(name)がボタンに入る、本物の形のカード。buttons は、ほかのボタンの名前
  const namedCard = (id: string, body: string, name: string, buttons: string[] = []) => `
    <article data-memo-id="${id}"><textarea aria-label="メモ">${body}</textarea>
      ${[`${name}を削除`, ...buttons].map((label) => `<button aria-label="${label}"></button>`).join("")}
    </article>`;

  it("名前に文字が入るカードを選ぶ。上に別のカードがあっても間違えない", async () => {
    await page.show(namedCard("1", "牛乳", "「牛乳」") + namedCard("2", "卵", "「卵」"));
    expect(await cardOf(page.tab, "卵").getAttribute("data-memo-id")).toBe("2");
  });

  it.each([
    ["切れ目のない長い文字でも、名前に入る所まで", "あ".repeat(30), `「${"あ".repeat(20)}…」`],
    ["何行もあれば、最初の行", "買い物\n牛乳", "「買い物」"],
    ["何も書いていなければ、「空のメモ」", "", "空のメモ"],
    ["初めの文字だけでも、途中にそれのある名前より先", "牛乳", "「牛乳と卵」"],
  ])("カードを選ぶ文字は、%sで探す", async (_, text, name) => {
    const others = ["「冷たい牛乳」", "「棚の空のメモ帳」"].map((other) =>
      namedCard("1", "", other),
    );
    await page.show(others.join("") + namedCard("2", "", name));
    expect(await cardOf(page.tab, text).getAttribute("data-memo-id")).toBe("2");
  });

  it("カードが出るのを待つ長さを選べる", async () => {
    await page.show("");
    await expect(untilShown(page.tab, "来ないメモ", 100)).rejects.toThrow("Timeout 100ms");
  });

  it("本文がちょうど同じカードが出るまで待つ。その文字を含むだけのカードでは終わらない", async () => {
    await page.show(namedCard("1", "牛乳と卵", "「牛乳と卵」"));
    let ended = false;
    const waiting = untilShown(page.tab, "牛乳").then(() => (ended = true));
    await page.tab.waitForTimeout(300);
    expect(ended).toBe(false);
    await page.show(namedCard("2", "牛乳", "「牛乳」"));
    await waiting;
  });

  it.each([
    ["本文のある", "「画像1」"],
    ["本文のない", "空のメモ"],
    ["画像だけの", "画像だけのメモ"],
  ])("%sカードで、画像を外すボタンとは間違えずに、削除のボタンを選ぶ", async (_, name) => {
    await page.show(namedCard("1", "", name, ["画像1を削除", "画像2を削除"]));
    const button = trashButton(page.tab.locator("article"));
    expect(await button.getAttribute("aria-label")).toBe(`${name}を削除`);
  });

  it("ゴミ箱のカードで、完全に削除するボタンとは間違えずに、元に戻すボタンを選ぶ", async () => {
    await page.show(namedCard("1", "", "空のメモ", ["空のメモを復元", "空のメモを完全削除"]));
    const button = restoreButton(page.tab.locator("article"));
    expect(await button.getAttribute("aria-label")).toBe("空のメモを復元");
  });

  it.each([
    ["ふつうのタブは、コンソールのエラーも", openTab, ["[phone] わざと", "[phone] exception:"]],
    ["静かなタブは、画面の例外だけを", openQuietTab, ["[phone] exception:"]],
  ])("%s、読み込みの間のものから出す", async (_, open, expected) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const html =
      "<script>console.error('わざと'); setTimeout(() => { throw new Error() })</script>";
    const fulfill = { contentType: "text/html; charset=utf-8", body: html };
    onTestFinished(await intercept(page.device, "**/early", (route) => route.fulfill(fulfill)));
    const tab = await open(page.device, `${page.server.url}early`, "phone");
    onTestFinished(() => tab.close());
    await vi.waitFor(() => expect(log.mock.calls.map(([first]) => first)).toEqual(expected));
  });

  it("ブラウザには、Playwright の起動の設定も渡す", async () => {
    await expect(startBrowser([], { executablePath: "/no/browser" })).rejects.toThrow(
      "/no/browser",
    );
  });

  it("文字を大きくしたブラウザを、起動の引数で始められる", async () => {
    const browser = await startBrowser(["--blink-settings=defaultFontSize=32"]);
    onTestFinished(() => browser.close());
    const tab = await browser.newPage();
    expect(await tab.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(
      "32px",
    );
  });

  it("名前に同じ文字の入ったカテゴリがあっても、そのボタンとは間違えずに、欄とボタンを選ぶ", async () => {
    const names = ["パスフレーズ", "メモを入力", "元に戻す", "更新する"];
    await page.show(`
      ${names.map((name) => `<button aria-label="「${name}」を削除"></button>`).join("")}
      <input aria-label="パスフレーズ">
      <textarea aria-label="メモを入力"></textarea>
      <button>元に戻す</button>
      <button onclick="textContent = '更新中'">更新する</button>`);
    await passphraseField(page.tab).fill("合言葉");
    await composerField(page.tab).fill("牛乳");
    expect(await undoButton(page.tab).textContent()).toBe("元に戻す");
    await update(page.tab);
    expect(await page.tab.getByRole("button", { name: "更新中" }).count()).toBe(1);
  });

  it("狭い画面で、閉じる途中のメニューがまだ見えていても、引き出し直す", async () => {
    const before = page.tab.viewportSize()!;
    onTestFinished(() => page.tab.setViewportSize(before));
    await page.tab.setViewportSize({ width: 400, height: 720 });
    await page.show(`
      <button aria-label="メニュー" aria-expanded="false" onclick="ariaExpanded = true">≡</button>
      <nav aria-label="メニュー">まだ見えている</nav>`);
    await openMenu(page.tab);
    const opener = page.tab.getByRole("button", { name: "メニュー" });
    expect(await opener.getAttribute("aria-expanded")).toBe("true");
  });

  it("文字を大きくしたブラウザでは、16px なら横に並ぶ幅でも、メニューを引き出す", async () => {
    const browser = await startBrowser(["--blink-settings=defaultFontSize=20"]);
    onTestFinished(() => browser.close());
    const tab = await browser.newPage({ viewport: { width: 900, height: 720 } });
    await tab.setContent(`
      <button aria-label="メニュー" aria-expanded="false" onclick="menu.hidden = false">≡</button>
      <nav id="menu" aria-label="メニュー" hidden>行き先</nav>`);
    expect(await (await openMenu(tab)).textContent()).toBe("行き先");
  });

  describe.each([
    ["広い画面では、並んでいるメニューから", 1280, ""],
    ["狭い画面では、メニューを引き出してから", 400, "hidden"],
  ])("%s", (_, width, hidden) => {
    beforeEach(async () => {
      const { tab } = page;
      const before = tab.viewportSize()!;
      onTestFinished(() => tab.setViewportSize(before));
      await tab.setViewportSize({ width, height: 720 });
      // 初めの画面の名前は、移る先の名前を含むもの(含むだけで、着いたとみなさないように)
      await page.show(`
        ${
          hidden &&
          `<button aria-label="メニュー" aria-expanded="false" onclick="
            menu.hidden = !menu.hidden;
            ariaExpanded = !menu.hidden;
          ">≡</button>`
        }
        <nav id="menu" aria-label="メニュー" ${hidden}>
          <a href="#1" onclick="setTimeout(() => (here.textContent = 'ゴミ箱'), 100)">ゴミ箱</a>
          <a href="#2">ゴミ箱の中</a>
          <button aria-label="「カテゴリの名前」の名前を変更"></button>
          <button onclick="field.hidden = false">カテゴリを追加</button>
          <input id="field" aria-label="カテゴリの名前" hidden onchange="setTimeout(() => (here.textContent = value), 100)">
        </nav>
        <h1 id="here">ゴミ箱と買い物</h1>`);
    });

    it("その名前の画面に移り、着くまで待つ", async () => {
      await goTo(page.tab, "ゴミ箱");
      expect(await page.tab.locator("h1").textContent()).toBe("ゴミ箱");
    });

    it("メニューを先に開いていても、閉じずに移る", async () => {
      await openMenu(page.tab);
      await goTo(page.tab, "ゴミ箱");
      expect(await page.tab.locator("h1").textContent()).toBe("ゴミ箱");
    });

    it("カテゴリを作り、その画面に着くまで待つ", async () => {
      await addCategory(page.tab, "買い物");
      expect(await page.tab.locator("h1").textContent()).toBe("買い物");
    });
  });

  it("カテゴリの名前の入力欄を、名前を変えるとき(後ろにカテゴリの名前が付く)も見つける。行のボタンは入らない", async () => {
    await page.show(`
      <button aria-label="「カテゴリの名前」の名前を変更"></button>
      <input aria-label="カテゴリの名前「買い物」" value="買い物">`);
    expect(await categoryNameField(page.tab).inputValue()).toBe("買い物");
  });

  it("画面の下に出ている知らせを、画面の上から、続く空白を詰めて返す。読み上げだけのものは入らない", async () => {
    await page.show(`<div class="toast" style="display: flex; flex-direction: column">
      <div role="status"><div class="alert">送れません。<br><button>再送信</button></div></div>
      <div role="status"><div class="alert">削除しました。</div></div>
      <div role="status" style="order: -1"><div class="alert">戻しました。</div></div>
      <div role="status">読み上げだけ</div></div>`);
    expect(await notices(page.tab)).toEqual([
      "戻しました。",
      "送れません。 再送信",
      "削除しました。",
    ]);
  });

  it("Service Worker が動き出すのを待ってから読み直すので、読み直した画面には付いている", async () => {
    onTestFinished(async () => {
      await page.tab.evaluate(async () =>
        (await navigator.serviceWorker.getRegistration())!.unregister(),
      );
      await page.tab.reload();
    });
    await page.tab.evaluate(() => void navigator.serviceWorker.register("/sw.js"));
    await reloadWithServiceWorker(page.tab);
    expect(await page.tab.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  });
});
