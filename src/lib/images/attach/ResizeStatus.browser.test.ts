import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { tick } from "svelte";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { Attachments } from "./attachments.svelte";
import ResizeStatus from "./ResizeStatus.svelte";
import { resizeImage, type ResizedImage } from "../resize";
import { imageFile, resized } from "../../../test/images";
import { RESULT_SHOWN_MS } from "../../sync/sync-status.svelte";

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
  await render(ResizeStatus, { attachments: new Attachments() });
  await expect.element(status).toBeInTheDocument();
  await expect.element(status).toBeEmptyDOMElement();
});

it("縮めている間は、そう読み上げに伝え(文字は見せない)、縮め終えたら、終わったと伝える", async () => {
  const { promise, resolve: finish } = Promise.withResolvers<ResizedImage>();
  vi.mocked(resizeImage).mockReturnValue(promise);
  const attachments = new Attachments();
  await render(ResizeStatus, { attachments });
  const adding = attachments.add([imageFile("a")]);
  await expect.element(status).toHaveTextContent("画像を縮小しています…");
  expect(status.element().getBoundingClientRect().width).toBeLessThanOrEqual(1);

  finish(resized("a"));
  await adding;
  await expect.element(status).toHaveTextContent("画像の縮小が終わりました。");
});

describe("終わったという知らせを消すまでの時間(時計は偽にする)", () => {
  // 時計を偽にする前に出しておく(出すまでを待つ道具が、時計を使うため)。読み上げの文は、待たずにその場で読む
  async function shown() {
    const attachments = new Attachments();
    await render(ResizeStatus, { attachments });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    return attachments;
  }

  async function resizeNow(attachments: Attachments) {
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
    await resizeNow(attachments);
    expect(text()).toBe("画像の縮小が終わりました。");
    await advance(RESULT_SHOWN_MS - 1);
    expect(text()).toBe("画像の縮小が終わりました。");
    await advance(1);
    expect(text()).toBe("");
  });

  it("消す前にまた縮め始めたら、縮めていると伝え、前の知らせの時間では消さない(また縮め終えてから数え直す)", async () => {
    const attachments = await shown();
    await resizeNow(attachments);
    await advance(RESULT_SHOWN_MS - 1_000);

    const { promise, resolve: finish } = Promise.withResolvers<ResizedImage>();
    vi.mocked(resizeImage).mockReturnValueOnce(promise);
    const adding = attachments.add([imageFile("b")]);
    await tick();
    expect(text()).toBe("画像を縮小しています…");
    finish(resized("b"));
    await adding;
    await tick();
    // 前の知らせの時間を過ぎても、また縮め終えた知らせは残す
    await advance(1_000);
    expect(text()).toBe("画像の縮小が終わりました。");
    await advance(RESULT_SHOWN_MS - 1_000);
    expect(text()).toBe("");
  });
});
