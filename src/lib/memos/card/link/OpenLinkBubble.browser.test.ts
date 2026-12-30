import { describe, expect, it, onTestFinished } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { textPosition } from "../../../../test/measured-textarea";
import { pressArea } from "../../../../test/press-area";
import { focusStandIn } from "../../../../test/stand-in";
import { applyTextSpacing } from "../../../../test/text-spacing";
import { emulateTouchScreen, touchSize } from "../../../../test/touch";
import { quietPeriod } from "../../../../test/wait";
import { LinkBubble } from "./link-bubble.svelte";
import OpenLinkBubble from "./OpenLinkBubble.svelte";

// いつ出すか・入力欄の側の扱いは、link-bubble と MemoCard のテストで確かめている
const LINK = "https://example.com";
const WITH_LINK = `見て ${LINK} です`;
// URL の中のどこか
const IN_URL = 10;
const link = page.getByRole("link", { name: `リンクを開く（新しいタブ）: ${LINK}` });

// カーソルを URL の上に置いた入力欄(本文は value)と、吹き出しを出す。
// 返す other は、入力欄・吹き出しのほかに選べる所
async function shown(value = WITH_LINK) {
  const other = focusStandIn();
  const textarea = document.body.appendChild(document.createElement("textarea"));
  onTestFinished(() => textarea.remove());
  textarea.value = value;
  // 上に出す吹き出しも、周りごと画面の中に入るよう、画面の上の端から離す
  textarea.style.marginTop = "80px";
  // WITH_LINK が1行に収まる幅にする(折り返すと、カーソルの行が最後の行でなくなるため)
  textarea.style.width = "300px";
  // 入力欄に案内を結び付けるのは bubble.describe(MemoCard のテストで確かめている)。ここでは、結び付けた先に案内があるかを見る
  textarea.setAttribute("aria-describedby", "link-hint");
  const bubble = new LinkBubble("link-hint");
  bubble.attachTextarea(textarea);
  textarea.focus();
  textarea.setSelectionRange(IN_URL, IN_URL);
  bubble.update();
  await render(OpenLinkBubble, { bubble });
  await expect.element(link).toBeVisible();
  return { textarea, other };
}

// 吹き出しを押しても、リンクを開かないようにする(テストの中で新しいタブを開かないように)
function keepLinksClosed() {
  const stop = (e: Event) => e.preventDefault();
  document.addEventListener("click", stop, true);
  onTestFinished(() => document.removeEventListener("click", stop, true));
}

// Esc が、ほかの Esc の扱い(狭い画面のサイドバーを閉じる)に、済んだと伝えたか
function escapeHandled(): () => boolean {
  let handled = false;
  const listen = (e: KeyboardEvent) => {
    if (e.key === "Escape") handled = e.defaultPrevented;
  };
  window.addEventListener("keydown", listen);
  onTestFinished(() => window.removeEventListener("keydown", listen));
  return () => handled;
}

it("新しいタブで、開いた先から元のページを触れない形で開く", async () => {
  await shown();
  await expect.element(link).toHaveAttribute("href", LINK);
  await expect.element(link).toHaveAttribute("target", "_blank");
  await expect.element(link).toHaveAttribute("rel", "noopener noreferrer");
});

it("出している間だけ、入力欄の説明に、Tab で移れることを出す(読み上げでは、吹き出しが出たことに気付けないため)", async () => {
  const { textarea, other } = await shown();
  await expect.element(textarea).toHaveAccessibleDescription("Tab で「リンクを開く」に移れます");
  // 説明として読むだけで、見て回るときには出さない
  await expect.element(page.getByText("Tab で「リンクを開く」に移れます")).not.toBeVisible();
  (link.element() as HTMLElement).focus();
  other.focus();
  await expect.element(link).not.toBeInTheDocument();
  await expect.element(textarea).toHaveAccessibleDescription("");
});

it("押しても、入力欄を選んだままにする(押した瞬間に入力欄から離れて、吹き出しが消えないように)", async () => {
  keepLinksClosed();
  const { textarea } = await shown();
  await userEvent.click(link);
  expect(document.activeElement).toBe(textarea);
  await expect.element(link).toBeVisible();
});

it("吹き出しで Esc を押すと、閉じて入力欄に戻る(吹き出しと一緒に、選択が消えないように)。戻っても出し直さない", async () => {
  const handled = escapeHandled();
  const { textarea } = await shown();
  (link.element() as HTMLElement).focus();
  await userEvent.keyboard("{Escape}");
  expect(document.activeElement).toBe(textarea);
  expect(handled()).toBe(true);
  await quietPeriod();
  await expect.element(link).not.toBeInTheDocument();
});

it("吹き出しから入力欄へ移っても消さず、ほかの所へ移ったら消す", async () => {
  const { textarea, other } = await shown();
  (link.element() as HTMLElement).focus();
  textarea.focus();
  await expect.element(link).toBeVisible();
  (link.element() as HTMLElement).focus();
  other.focus();
  await expect.element(link).not.toBeInTheDocument();
});

describe("出している間に、本文の並びが変わったとき", () => {
  // 後ろに行が続くため、吹き出しはカーソルの行のすぐ下に出る。幅を狭めると、URL は2行目に送られる
  const BODY = `${WITH_LINK}\n次の行`;

  // 吹き出しが、カーソルの行のすぐ下・URL の始まりにあるか(ずれの大きさ。1px に満たない端数は、丸めて除く)
  function offset(textarea: HTMLTextAreaElement) {
    const field = textarea.getBoundingClientRect();
    const box = link.element().getBoundingClientRect();
    const line = textPosition(textarea, textarea.selectionStart);
    const start = textPosition(textarea, textarea.value.indexOf(LINK));
    return {
      top: Math.round(box.top - field.top - line.top - line.height),
      left: Math.round(box.left - field.left - start.left),
    };
  }

  it.each([
    ["入力欄", false],
    ["吹き出し(Tab で移った)", true],
  ])("%s を選んでいて、入力欄の幅が変わったら、カーソルの行に付いていく", async (_, onBubble) => {
    const { textarea } = await shown(BODY);
    if (onBubble) (link.element() as HTMLElement).focus();
    const before = textPosition(textarea, IN_URL).top;
    textarea.style.width = "170px";
    expect(textPosition(textarea, IN_URL).top).toBeGreaterThan(before);
    await expect.poll(() => offset(textarea)).toEqual({ top: 0, left: 0 });
  });

  it("幅が変わって、また元に戻っても、付いていく(スマホを横にして、戻したとき等)", async () => {
    const { textarea } = await shown(BODY);
    for (const width of ["170px", "300px"]) {
      textarea.style.width = width;
      await expect.poll(() => offset(textarea)).toEqual({ top: 0, left: 0 });
      // 幅の変化の知らせが済んでから、次を変える
      await quietPeriod();
    }
  });

  it("後ろの文字が折り返して、カーソルの行が最後の行でなくなったら、行の上から下に移る", async () => {
    const { textarea } = await shown(WITH_LINK);
    const field = textarea.getBoundingClientRect();
    expect(link.element().getBoundingClientRect().bottom).toBeLessThan(
      field.top + field.height / 2,
    );
    textarea.style.width = "190px";
    await expect.poll(() => offset(textarea)).toEqual({ top: 0, left: 0 });
  });

  it("幅が変わって URL が折り返したら、URL の始まりの行ではなく、カーソルの行に付いていく", async () => {
    const { textarea } = await shown(BODY);
    const start = BODY.indexOf(LINK);
    const end = start + LINK.length;
    textarea.setSelectionRange(end, end);
    textarea.style.width = "100px";
    expect(textPosition(textarea, end).top).toBeGreaterThan(textPosition(textarea, start).top);
    await expect.poll(() => offset(textarea).top).toBe(0);
  });

  it.each([
    ["入力欄", false],
    ["吹き出し", true],
  ])(
    "%s を選んでいて、文字の間が広がったら、入力欄の大きさは変わらなくても、URL の始まりに付いていく",
    async (_, onBubble) => {
      const { textarea } = await shown(BODY);
      // 前のテストで外したスタイルの知らせが済むまで待つ(済む前に当て直すと、変わっていないことになるため)
      await quietPeriod();
      if (onBubble) (link.element() as HTMLElement).focus();
      const size = [textarea.offsetWidth, textarea.offsetHeight];
      const before = textPosition(textarea, BODY.indexOf(LINK)).left;
      applyTextSpacing();
      expect(textPosition(textarea, BODY.indexOf(LINK)).left).toBeGreaterThan(before);
      expect([textarea.offsetWidth, textarea.offsetHeight]).toEqual(size);
      await expect.poll(() => offset(textarea)).toEqual({ top: 0, left: 0 });
    },
  );

  // 値を書き換えると、カーソルは本文の終わりに移る
  it.each([
    ["URL のない本文", "ほかの端末の本文"],
    ["カーソルの所が別の URL の本文", "ほかの端末の本文\n\nhttps://other.example"],
  ])(
    "吹き出しを選んでいる間に、%s に替わっていたら、消しも動かしもしない(選択がページの頭に落ちたり、別の URL の所で前の URL を開いたりしないように)",
    async (_, body) => {
      const { textarea } = await shown(BODY);
      (link.element() as HTMLElement).focus();
      const place = () => {
        const { left, top } = link.element().getBoundingClientRect();
        return { left, top };
      };
      const before = place();
      textarea.value = body;
      textarea.style.width = "170px";
      await quietPeriod();
      await expect.element(link).toHaveFocus();
      expect(place()).toEqual(before);
    },
  );
});

describe("押せる所の高さ", () => {
  // 見た目の上・下へ、それぞれどれだけ広いか
  const extended = () => {
    const area = pressArea(link.element());
    const box = link.element().getBoundingClientRect();
    return { height: area.height, above: box.top - area.top, below: area.bottom - box.bottom };
  };

  it("指で触る端末(スマホ)では、指で押す高さにする。カーソルの行の側へは、ほとんど広げない(URL を押し直してカーソルを動かすつもりで、リンクが開かないように)", async () => {
    await emulateTouchScreen();
    // 最後の行では、カーソルの行の上に出る
    await shown();
    const { height, above, below } = extended();
    expect(height).toBe(touchSize());
    expect(below).toBeLessThan(4);
    expect(above).toBeGreaterThan(below);
  });

  it("指で触る端末で、カーソルの行の下に出るとき(後ろに行が続く)も、同じく反対の側へ広げる", async () => {
    await emulateTouchScreen();
    await shown(`${WITH_LINK}\n次の行`);
    const { height, above, below } = extended();
    expect(height).toBe(touchSize());
    expect(above).toBeLessThan(4);
    expect(below).toBeGreaterThan(above);
  });

  it("マウスが主の端末(PC)では、見た目のまま", async () => {
    await shown();
    expect(extended().height).toBe(link.element().getBoundingClientRect().height);
  });
});
