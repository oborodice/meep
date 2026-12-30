import { describe, expect, it } from "vitest";
import { linesToLastLink, splitByLinks, urlAt } from "./link";

// 本文の中の text の位置(カーソルを text の始まりに置いたときの position)
function at(body: string, text: string): number {
  const index = body.indexOf(text);
  if (index < 0) throw new Error(`"${text}" is not in the body`);
  return index;
}

describe("urlAt", () => {
  describe("カーソルの位置", () => {
    const url = "https://example.com/a";
    const body = `メモ ${url} を見る`;
    const start = at(body, url);
    const end = start + url.length;

    it("URL の上にあれば、その URL と始まる位置を返す", () => {
      expect(urlAt(body, start + 5)).toEqual({ url, start });
    });

    it("URL のすぐ前とすぐ後ろでも返す", () => {
      expect(urlAt(body, start)?.url).toBe(url);
      expect(urlAt(body, end)?.url).toBe(url);
    });

    it("URL から離れていれば null", () => {
      expect(urlAt(body, start - 1)).toBeNull();
      expect(urlAt(body, end + 1)).toBeNull();
    });

    it("URL が2つあれば、カーソルのある方を返す", () => {
      const two = "https://a.example https://b.example";
      expect(urlAt(two, at(two, "b.example"))?.url).toBe("https://b.example");
    });
  });

  describe("開ける URL", () => {
    it("http も開ける", () => {
      expect(urlAt("http://example.com", 0)?.url).toBe("http://example.com");
    });

    it("大文字で書いても見つける", () => {
      expect(urlAt("HTTPS://example.com", 0)?.url).toBe("HTTPS://example.com");
      expect(urlAt("Http://example.com", 0)?.url).toBe("Http://example.com");
    });

    it("http・https 以外は開かない", () => {
      expect(urlAt("javascript:alert(1)", 0)).toBeNull();
      expect(urlAt("ftp://example.com", 0)).toBeNull();
    });

    it("URL として読めないものは開かない", () => {
      expect(urlAt("https://[x", 0)).toBeNull();
    });

    it.each([
      ["名前", "https://accounts.google.com@evil.example/login"],
      ["名前とパスワード", "https://name:pass@evil.example"],
      ["パスワードだけ", "https://:pass@evil.example"],
      ["空の名前", "https://@evil.example"],
      ["空の名前とパスワード", "https://:@evil.example"],
      ["@ を含む名前", "https://a@b@evil.example"],
      ["文字の並びを逆に見せる記号(U+202E)のある名前", "https://name\u202E@evil.example"],
      ["空の名前(パスにも @ がある)", "https://@evil.example/@name"],
      ["余分な \\ と / に続く名前", "https://\\/accounts.google.com@evil.example"],
    ])("ホストの前に%sがあれば、どこにカーソルを置いても開かない: %s", (_, url) => {
      for (let i = 0; i <= url.length; i++) expect(urlAt(url, i)).toBeNull();
    });

    it.each([
      "https://example.com/@name",
      "https://example.com?q=a@b",
      "https://example.com#@name",
      "https://example.com/＠name",
      "https://example.com/%40name",
      // ブラウザは \ を / と同じに読むため、@ はパスの中
      "https://example.com\\@name",
    ])("ホストより後ろの @ は、あっても開ける: %s", (url) => {
      expect(urlAt(url, 0)?.url).toBe(url);
    });

    it("名前のある URL の後ろの、ほかの URL は開ける", () => {
      const body = "https://name@evil.example https://good.example/@name";
      expect(urlAt(body, at(body, "good"))?.url).toBe("https://good.example/@name");
    });
  });

  describe("URL の区切り", () => {
    // パスの途中では残し、URL の終わりとホストのすぐ後では区切る記号
    const FULL_WIDTH_SIGNS = ["！", "？", "：", "；", "，", "．", "…", "・"];

    it("日本語の文に続けて書いても、URL の始まりから見つける", () => {
      const body = "詳しくはhttps://example.com";
      expect(urlAt(body, body.length)).toEqual({
        url: "https://example.com",
        start: at(body, "https"),
      });
    });

    it.each([
      ["半角の空白", " "],
      ["全角の空白", "　"],
      ["タブ", "\t"],
    ])("%sで区切る", (_, space) => {
      const body = `https://example.com${space}次`;
      expect(urlAt(body, 0)?.url).toBe("https://example.com");
      expect(urlAt(body, at(body, "次"))).toBeNull();
    });

    it("改行で区切る", () => {
      const body = "https://example.com\n次の行";
      expect(urlAt(body, 0)?.url).toBe("https://example.com");
      expect(urlAt(body, at(body, "次"))).toBeNull();
    });

    it("日本語の括弧・句読点で区切る", () => {
      expect(urlAt("「https://example.com」", 1)?.url).toBe("https://example.com");
      expect(urlAt("『https://example.com』", 1)?.url).toBe("https://example.com");
      expect(urlAt("（https://example.com）", 1)?.url).toBe("https://example.com");
      expect(urlAt("https://example.com、次", 0)?.url).toBe("https://example.com");
      expect(urlAt("https://example.com。", 0)?.url).toBe("https://example.com");
    });

    it.each(["【】", "《》", "〈〉", "〔〕", "［］", "｛｝", "＜＞", "“”"])(
      "%s でも区切る(囲んでも、後ろに続けても)",
      (pair) => {
        const [open, close] = pair;
        expect(urlAt(`${open}https://example.com${close}`, 1)?.url).toBe("https://example.com");
        expect(urlAt(`https://example.com/a${open}公式${close}`, 0)?.url).toBe(
          "https://example.com/a",
        );
      },
    );

    it.each(["「", "『", "（", "<"])("後ろに %s が続いても区切る", (mark) => {
      expect(urlAt(`https://example.com${mark}公式`, 0)?.url).toBe("https://example.com");
    });

    it('< > " で区切る', () => {
      expect(urlAt("<https://example.com>", 1)?.url).toBe("https://example.com");
      expect(urlAt('"https://example.com"', 1)?.url).toBe("https://example.com");
    });

    it.each([".", ",", "!", "?", ":", ";", "'", "]", "’"])(
      "後ろに続く %s は URL に含めない",
      (mark) => {
        expect(urlAt(`https://example.com${mark}`, 0)?.url).toBe("https://example.com");
      },
    );

    it.each(FULL_WIDTH_SIGNS)(
      "全角の %s は、後ろに続いても、ホストのすぐ後に文が続いても、URL に含めない",
      (mark) => {
        expect(urlAt(`https://example.com/a${mark}`, 0)?.url).toBe("https://example.com/a");
        expect(urlAt(`https://example.com${mark}すごい`, 0)?.url).toBe("https://example.com");
      },
    );

    it.each(FULL_WIDTH_SIGNS)(
      "全角の %s は、パスの途中では残す(ページの題名にあるため)",
      (mark) => {
        const url = `https://example.com/a${mark}b`;
        expect(urlAt(url, 0)?.url).toBe(url);
      },
    );

    it("後ろに続く記号が2つ以上でも、全部 URL に含めない", () => {
      expect(urlAt("(詳しくはhttps://example.com).", 5)?.url).toBe("https://example.com");
    });

    it("URL の途中の記号は残す", () => {
      const url = "https://example.com:8080/a.b?q=1,2";
      expect(urlAt(url, 0)?.url).toBe(url);
    });

    it.each([
      "https://example.com/",
      "https://ja.wikipedia.org/wiki/日本",
      "https://ja.wikipedia.org/wiki/レオナルド・ダ・ヴィンチ",
      "https://example.com?q=本当？はい",
      "https://example.com#本当？はい",
    ])("URL の終わりの / と、中の日本語・途中の記号は残す: %s", (url) => {
      expect(urlAt(url, 0)?.url).toBe(url);
    });

    // 直さないと決めた動き。URL の後ろに文を続けるときは、空白か括弧・句読点で区切って書いてもらう
    it("区切らずに続けた日本語は URL に含める(パスの日本語と見分けられないため)", () => {
      expect(urlAt("https://example.comを見る", 0)?.url).toBe("https://example.comを見る");
    });

    it("閉じ括弧は、URL の中の開き括弧と対になっていれば残す", () => {
      const wiki = "https://ja.wikipedia.org/wiki/Foo_(bar)";
      expect(urlAt(wiki, 0)?.url).toBe(wiki);
      expect(urlAt(`(${wiki})`, 1)?.url).toBe(wiki);
      expect(urlAt(`${wiki}.`, 0)?.url).toBe(wiki);
    });

    it("後ろに閉じ括弧がいくつ続いても、対になる分だけを残す", () => {
      const url = "https://example.com/(a)_(b)";
      expect(urlAt(`${url})).)`, 0)?.url).toBe(url);
    });

    // 括弧の数の2乗の時間がかかると、この長さで10秒を超え、画面が固まる。1度数えるだけなら、数ミリ秒
    it("閉じ括弧がとても長く続いても、固まらない", () => {
      const before = performance.now();
      expect(urlAt(`https://example.com/${")".repeat(50_000)}`, 0)?.url).toBe(
        "https://example.com/",
      );
      expect(performance.now() - before).toBeLessThan(2000);
    });

    it("URL を囲む括弧は URL に含めない", () => {
      expect(urlAt("(https://example.com)", 1)?.url).toBe("https://example.com");
    });
  });
});

// URL の見つけ方(区切り・開ける URL)は urlAt と同じ所を通るため、上で確かめている
describe("splitByLinks", () => {
  it("本文を、URL とそれ以外に前から順に分ける(つなげると本文に戻る)", () => {
    const body = "見て https://a.example と https://b.example です";
    const parts = splitByLinks(body);
    expect(parts).toEqual([
      { text: "見て ", link: false },
      { text: "https://a.example", link: true },
      { text: " と ", link: false },
      { text: "https://b.example", link: true },
      { text: " です", link: false },
    ]);
    expect(parts.map((part) => part.text).join("")).toBe(body);
  });

  it("本文の頭と終わりが URL なら、空の部分は作らない", () => {
    expect(splitByLinks("https://example.com")).toEqual([
      { text: "https://example.com", link: true },
    ]);
  });

  it("URL がなければ、本文を1つの部分で返す(空の本文なら、部分もない)", () => {
    expect(splitByLinks("本文")).toEqual([{ text: "本文", link: false }]);
    expect(splitByLinks("")).toEqual([]);
  });

  it("開けない URL は、ほかの文字と同じに扱う", () => {
    expect(splitByLinks("https://[bad")).toEqual([{ text: "https://[bad", link: false }]);
  });
});

describe("linesToLastLink", () => {
  it("本文の初めから、最後の URL のある行の終わりまでを、行ごとに返す(空の行も)", () => {
    const body = "一\n\nhttps://a.example\n二 https://b.example です\n三\n四";
    expect(linesToLastLink(body)).toEqual([
      "一",
      "",
      "https://a.example",
      "二 https://b.example です",
    ]);
  });

  it("最後の行に URL があれば、全ての行を返す", () => {
    expect(linesToLastLink("一\nhttps://example.com")).toEqual(["一", "https://example.com"]);
  });

  it("名前のある URL の行は、最後の URL のある行に数えない", () => {
    expect(linesToLastLink("https://good.example\nhttps://name@evil.example")).toEqual([
      "https://good.example",
    ]);
  });

  it("URL がなければ、何も返さない", () => {
    expect(linesToLastLink("一\n二")).toEqual([]);
    expect(linesToLastLink("")).toEqual([]);
  });
});
