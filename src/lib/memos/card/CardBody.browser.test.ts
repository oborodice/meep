import { createRawSnippet } from "svelte";
import { createAttachmentKey } from "svelte/attachments";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { lines } from "../../../test/lines";
import CardBody from "./CardBody.svelte";

// 本文の欄のつなぎ(渡したもの・差し込むもの)と、カードでの折りたたみの出し入れを確かめる。
// 何行でたたむか・たたんだ高さの測り方は、collapsible のテストで確かめている
// 折りたたむのは、10行を超えたとき
// 下の端を薄くしているか(マスクが効いているか。URL の下線も一緒に薄くするため、入力欄を包む囲みに付ける)
const faded = () => getComputedStyle(textarea().parentElement!).maskImage !== "none";
// 全文が見えているか(入力欄の高さが中身に足りているか)
const fullyShown = () => textarea().clientHeight >= textarea().scrollHeight;
// どのメモか(memoName)。「全て表示」の名前に入れる
const NAME = "「買い物」";
const TEN_LINES = lines(10);
const ELEVEN_LINES = lines(11);

const input = page.getByRole("textbox", { name: "メモ" });
const showAll = page.getByRole("button", { name: /を全て表示$/ });
const fold = page.getByRole("button", { name: /を折りたたむ$/ });

function textarea(): HTMLTextAreaElement {
  return input.element() as HTMLTextAreaElement;
}

type Props = Partial<Parameters<typeof CardBody>[1]>;

// 本文の欄を出す。card は、描画した入れ物(「折りたたむ」で、その頭まで戻す)
async function shown(body: string, props: Props = {}) {
  let container!: HTMLElement;
  const rendered = await render(CardBody, { body, name: NAME, card: () => container, ...props });
  container = rendered.container;
  return { container, changeTo: (next: string) => rendered.rerender({ body: next }) };
}

it("1行のメモの本文は、1行分の高さ(1画面に多くのカードを出すため。daisyUIの最低の高さは外す)", async () => {
  await shown("本文");
  const style = getComputedStyle(textarea());
  const content =
    textarea().clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  expect(content).toBe(parseFloat(style.lineHeight));
});

it("本文を出し、渡した処理と仕組みを入力欄に付ける", async () => {
  const oninput = vi.fn();
  const attached = vi.fn();
  await shown("本文", { oninput, [createAttachmentKey()]: attached });
  await expect.element(input).toHaveValue("本文");
  expect(attached).toHaveBeenCalledWith(textarea());
  await userEvent.type(input, "足す");
  expect(oninput).toHaveBeenCalled();
});

it("差し込んだものは、入力欄の後、「全て表示」の前に出す", async () => {
  const children = createRawSnippet(() => ({ render: () => "<a href='#x'>差し込み</a>" }));
  await shown(ELEVEN_LINES, { children });
  const link = page.getByRole("link", { name: "差し込み" }).element();
  expect(textarea().compareDocumentPosition(link)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(link.compareDocumentPosition(showAll.element())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

it("書き足して行が増えたら、高さを合わせる(1行の欄のまま、続きを隠さない)", async () => {
  await shown("1行目");
  const oneLine = textarea().clientHeight;
  await userEvent.type(input, "{Enter}2行目{Enter}3行目");
  expect(textarea().clientHeight).toBeGreaterThan(oneLine);
  expect(textarea().clientHeight).toBeGreaterThanOrEqual(textarea().scrollHeight);
});

// 線の引き方(位置・色・折り返し・送り等)は、LinkUnderlines のテストで確かめている
it("本文の URL に下線を引く", async () => {
  await shown("見て https://example.com");
  const line = page.getByText("https://example.com").element();
  expect(getComputedStyle(line).textDecorationLine).toBe("underline");
});

it("readonly なら、本文の URL に下線を引かない(ゴミ箱ではリンクを開けず、押せるように見せないため)", async () => {
  const { container } = await shown("見て https://example.com", { readonly: true });
  await expect.element(input).toHaveValue("見て https://example.com");
  const underlined = [...container.querySelectorAll("*")].filter(
    (element) => getComputedStyle(element).textDecorationLine === "underline",
  );
  expect(underlined).toEqual([]);
});

it("readonly なら、書き換えられない", async () => {
  await shown("本文", { readonly: true });
  await expect.element(input).toHaveAttribute("readonly");
});

describe("折りたたみ", () => {
  it("10行を超えたら、たたんで出す(高さを止め、下の端を薄くし、「全て表示」を出す)", async () => {
    await shown(ELEVEN_LINES);
    await expect.element(showAll).toBeInTheDocument();
    expect(fullyShown()).toBe(false);
    expect(faded()).toBe(true);
  });

  it("「全て表示」の読み上げの名前に、どのメモかを入れる", async () => {
    await shown(ELEVEN_LINES);
    await expect.element(showAll).toHaveAccessibleName(`${NAME}を全て表示`);
  });

  it("10行までなら、たたまない", async () => {
    await shown(TEN_LINES);
    await expect.element(showAll).not.toBeInTheDocument();
    await expect.poll(fullyShown).toBe(true);
    expect(faded()).toBe(false);
  });

  it("「全て表示」で全文を出し、「折りたたむ」でたたむ", async () => {
    await shown(ELEVEN_LINES);
    await userEvent.click(showAll);
    await expect.element(fold).toBeInTheDocument();
    await expect.poll(fullyShown).toBe(true);
    expect(faded()).toBe(false);
    await userEvent.click(fold);
    await expect.element(showAll).toBeInTheDocument();
  });

  it("たたんだら、カードの上の端が画面の外に出たときは、カードの頭まで戻す", async () => {
    const { container: card } = await shown(ELEVEN_LINES);
    // 画面を下に送れるよう、カードの後ろに余白を足す。前にも余白を足し、カードの頭が画面の頭と別の所になるようにする
    // (渡したカードではなく、画面の頭まで戻していたら気付けるように)
    const spacer = document.body.appendChild(document.createElement("div"));
    spacer.style.height = "3000px";
    const before = document.createElement("div");
    before.style.height = "500px";
    card.before(before);
    onTestFinished(() => {
      spacer.remove();
      before.remove();
    });
    await userEvent.click(showAll);
    scrollBy(0, card.getBoundingClientRect().top + 100);
    expect(card.getBoundingClientRect().top).toBeLessThan(0);
    // 押す前に画面を動かさないよう、要素を直接押す(userEvent は、押す前に要素が見える所まで画面を動かす)
    (fold.element() as HTMLElement).click();
    await expect.poll(() => card.getBoundingClientRect().top).toBe(0);
  });

  it("書ける欄は、選んだら全文を出す(続きが隠れたまま書かないように)。渡した onfocus も呼ぶ", async () => {
    const onfocus = vi.fn();
    await shown(ELEVEN_LINES, { onfocus });
    await userEvent.click(input);
    await expect.element(fold).toBeInTheDocument();
    expect(onfocus).toHaveBeenCalled();
  });

  it("書ける欄は、Tab で来たら、カーソルを本文の終わりに置く(続きを書き足せるように)", async () => {
    await shown(ELEVEN_LINES);
    await userEvent.tab();
    await userEvent.keyboard("足す");
    await expect.element(input).toHaveValue(`${ELEVEN_LINES}足す`);
  });

  it("読むだけの欄は、選んでも全文を出さない", async () => {
    await shown(ELEVEN_LINES, { readonly: true });
    await userEvent.click(input);
    await expect.element(showAll).toBeInTheDocument();
  });

  it("読むだけの欄は、Tab で選んでも本文の頭を見せる(キーでは頭まで送り返せないため)。選ぶ前に、ほかの端末やタブで本文が変わっても", async () => {
    const { changeTo } = await shown(lines(30), { readonly: true });
    await userEvent.tab();
    expect(document.activeElement).toBe(textarea());
    expect(textarea().scrollTop).toBe(0);
    await userEvent.tab();
    await expect.element(showAll).toHaveFocus();
    await changeTo(lines(31));
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(textarea());
    expect(textarea().scrollTop).toBe(0);
  });

  it("読むだけの欄は、Tab で来たら、キーで頭から選べる(見えている所から写せるように)", async () => {
    await shown(ELEVEN_LINES, { readonly: true });
    await userEvent.tab();
    await userEvent.keyboard("{Shift>}{End}{/Shift}");
    expect(getSelection()?.toString()).toBe("1行目");
  });

  it("読むだけの欄で選んだ文字は、離れて戻っても選んだまま(写せるように)", async () => {
    await shown(ELEVEN_LINES, { readonly: true });
    await userEvent.tab();
    const end = textarea().value.length;
    textarea().setSelectionRange(3, end);
    await userEvent.tab();
    await userEvent.tab({ shift: true });
    expect([textarea().selectionStart, textarea().selectionEnd]).toEqual([3, end]);
  });

  it("本文が変わったら(ほかの端末やタブの変更)、たたむかを確かめ直す", async () => {
    const { changeTo } = await shown(TEN_LINES);
    await changeTo(ELEVEN_LINES);
    await expect.element(showAll).toBeInTheDocument();
    await changeTo(TEN_LINES);
    await expect.element(showAll).not.toBeInTheDocument();
  });
});
