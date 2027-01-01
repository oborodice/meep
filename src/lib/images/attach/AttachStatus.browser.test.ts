import { beforeEach, describe, expect, it, vi } from "vitest";
import { tick } from "svelte";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Attachments } from "./attachments.svelte";
import AttachStatus from "./AttachStatus.svelte";
import { resizeImage, UnreadableImageError, type ResizedImage } from "../resize";
import { imageFile, resized } from "../../../test/images";
import { openDialog } from "../../../test/open-dialog";
import { isVisuallyHidden } from "../../../test/visually-hidden";
import { NOTICE_SHOWN_MS } from "../../shown-for.svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";

// 縮める処理は差し替える(縮めている間を作るため。縮めることは、resize のテストで確かめている)
vi.mock("../resize", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../resize")>()),
  resizeImage: vi.fn(),
}));

const status = page.getByRole("status");

beforeEach(() => {
  vi.mocked(resizeImage).mockReset();
});

it("縮める前は何も読まないが、読み上げの囲みは置いておく(囲みごと出すと、読まれないことがあるため)", async () => {
  await render(AttachStatus, { attachments: new Attachments() });
  await expect.element(status).toBeInTheDocument();
  // 待つと、出ていても、消す時間が過ぎて消えるため、すぐ見る
  await tick();
  expect(status.element().textContent!.trim()).toBe("");
});

it("縮めている間は、添付していると読み上げに伝え(文字は見せない)、終えたら、付けられた枚数を伝える", async () => {
  const { promise, resolve: finish } = Promise.withResolvers<ResizedImage>();
  vi.mocked(resizeImage).mockReturnValue(promise);
  const attachments = new Attachments();
  await render(AttachStatus, { attachments });
  const adding = attachments.add([imageFile("a")]);
  await expect.element(status).toHaveTextContent("画像を添付しています…");
  expect(isVisuallyHidden(status.element())).toBe(true);

  finish(resized("a"));
  await adding;
  await expect.element(status).toHaveTextContent("画像を1枚添付しました。");
});

it("1枚も付けられなければ、終えても何も伝えない(付けられなかったことは、ImageErrors が伝える)", async () => {
  const { promise, reject } = Promise.withResolvers<ResizedImage>();
  vi.mocked(resizeImage).mockReturnValue(promise);
  const attachments = new Attachments();
  await render(AttachStatus, { attachments });
  const adding = attachments.add([imageFile("a.heic")]);
  await expect.element(status).toHaveTextContent("画像を添付しています…");
  reject(new UnreadableImageError());
  await adding;
  // 待つと、伝えても、出しておく時間が過ぎて消えるため、その場で見る
  await tick();
  expect(status.element().textContent!.trim()).toBe("");
});

it("出す前に添付し終えていた分は、伝えない(画面を移って戻る等で、同じメモのカードがまた出たときに、もう一度読まないように)", async () => {
  vi.mocked(resizeImage).mockResolvedValue(resized("a"));
  const attachments = new Attachments();
  await attachments.add([imageFile("a")]);
  await render(AttachStatus, { attachments });
  // 待つと、伝えても、出しておく時間が過ぎて消えるため、その場で見る
  await tick();
  expect(status.element().textContent!.trim()).toBe("");
});

it("枚数を伝えている間に、ほかの書きかけに替わっても、文を変えない", async () => {
  vi.mocked(resizeImage).mockResolvedValue(resized("a"));
  const attachments = new Attachments();
  const { rerender } = await render(AttachStatus, { attachments });
  await attachments.add([imageFile("a"), imageFile("b")]);
  await expect.element(status).toHaveTextContent("画像を2枚添付しました。");
  await rerender({ attachments: new Attachments() });
  expect(status.element().textContent!.trim()).toBe("画像を2枚添付しました。");
});

describe("添付した枚数の知らせを消すまでの時間(時計は偽にする)", () => {
  // 時計を偽にする前に出しておく(出すまでを待つ道具が、時計を使うため)。読み上げの文は、待たずにその場で読む
  async function shown() {
    const attachments = new Attachments();
    await render(AttachStatus, { attachments });
    useFakeTimeouts();
    return attachments;
  }

  async function attachNow(attachments: Attachments) {
    vi.mocked(resizeImage).mockResolvedValueOnce(resized("a"));
    await attachments.add([imageFile("a")]);
    await tick();
  }

  function text(): string {
    return status.element().textContent!.trim();
  }

  async function advance(ms: number) {
    vi.advanceTimersByTime(ms);
    await tick();
  }

  it("しばらくすると消す(後で見て回ったときに、古い知らせを読まないように)", async () => {
    const attachments = await shown();
    await attachNow(attachments);
    expect(text()).toBe("画像を1枚添付しました。");
    await advance(NOTICE_SHOWN_MS - 1);
    expect(text()).toBe("画像を1枚添付しました。");
    await advance(1);
    expect(text()).toBe("");
  });

  it("消す前にまた縮め始めたら、添付していると伝え、前の知らせの時間では消さない(また縮め終えてから数え直す)", async () => {
    const attachments = await shown();
    await attachNow(attachments);
    await advance(NOTICE_SHOWN_MS - 1_000);

    const { promise, resolve: finish } = Promise.withResolvers<ResizedImage>();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    const adding = attachments.add([imageFile("b")]);
    await tick();
    expect(text()).toBe("画像を添付しています…");
    finish(resized("b"));
    await adding;
    await tick();
    // 前の知らせの時間を過ぎても、また縮め終えた知らせは残す
    await advance(1_000);
    expect(text()).toBe("画像を1枚添付しました。");
    await advance(NOTICE_SHOWN_MS - 1_000);
    expect(text()).toBe("");
  });

  it("消す前にまた添付して、1枚も付けられなければ、前の知らせも消す(もう一度読まないように)", async () => {
    const attachments = await shown();
    await attachNow(attachments);
    expect(text()).toBe("画像を1枚添付しました。");

    const { promise, reject } = Promise.withResolvers<ResizedImage>();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    const adding = attachments.add([imageFile("b.heic")]);
    await tick();
    expect(text()).toBe("画像を添付しています…");
    reject(new UnreadableImageError());
    await adding;
    await tick();
    expect(text()).toBe("");
  });
});

it("モーダルの dialog が開いている間に縮め終えたら、閉じてから枚数を伝える(後ろの知らせは、読み上げに出ないため)", async () => {
  vi.mocked(resizeImage).mockResolvedValue(resized("a"));
  const attachments = new Attachments();
  await render(AttachStatus, { attachments });
  const dialog = openDialog();
  await attachments.add([imageFile("a"), imageFile("b")]);
  await tick();
  expect(status.element().textContent!.trim()).toBe("");
  dialog.close();
  await expect.element(status).toHaveTextContent("画像を2枚添付しました。");
});

it("止めた所(狭い画面でメニューを引き出した間の中身)で縮め終えたら、また使えるようになってから枚数を伝える", async () => {
  vi.mocked(resizeImage).mockResolvedValue(resized("a"));
  const attachments = new Attachments();
  const { container } = await render(AttachStatus, { attachments });
  container.inert = true;
  await attachments.add([imageFile("a"), imageFile("b")]);
  await tick();
  expect(container.textContent!.trim()).toBe("");
  container.inert = false;
  await expect.element(status).toHaveTextContent("画像を2枚添付しました。");
});
