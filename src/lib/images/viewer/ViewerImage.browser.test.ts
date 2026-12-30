import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { loadImage } from "../load";
import { LoadedImage } from "../loaded-image.svelte";
import { LOADING_DELAY_MS } from "./LoadingMark.svelte";
import ViewerImage from "./ViewerImage.svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { webp } from "../../../test/images";
import { setBrowserTextSize } from "../../../test/text-size";
import { NARROW, WIDE, setViewport } from "../../../test/viewport";
import { quietPeriod } from "../../../test/wait";

// 画像の読み方は差し替える(読めない・サインインが要るときの扱いは、LoadedImage のユニットテストで確かめている)
vi.mock("../load", () => ({ loadImage: vi.fn() }));

const image = page.getByRole("img", { name: "画像1" });
const failure = page.getByRole("alert");
const loadingMark = page.getByRole("status").getByText("画像を読み込んでいます…");

// 種類ごとに、読み終わるのをテストから進める形にする
function loadOnDemand() {
  const finish = new Map<string, (blob: Blob | undefined) => void>();
  vi.mocked(loadImage).mockImplementation(
    (_memoId, _id, kind) => new Promise((resolve) => finish.set(kind, resolve)),
  );
  return (kind: "thumb" | "large", blob: Blob | undefined) => finish.get(kind)!(blob);
}

function show(current = true) {
  return render(ViewerImage, { memoId: "m", id: "i", label: "画像1", current });
}

beforeEach(() => {
  vi.mocked(loadImage).mockReset();
});

it("付いているメモと画像の ID で、サムネイルと大きい画像を読み、大きい画像を名前を付けて出す", async () => {
  const thumb = webp();
  const large = webp();
  vi.mocked(loadImage).mockImplementation(async (_memoId, _id, kind) =>
    kind === "large" ? large : thumb,
  );
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  await show();
  await expect.poll(() => loadImage).toHaveBeenCalledWith("m", "i", "large");
  expect(loadImage).toHaveBeenCalledWith("m", "i", "thumb");
  const urlOf = (blob: Blob) =>
    createObjectURL.mock.results[createObjectURL.mock.calls.findIndex(([b]) => b === blob)]?.value;
  await expect.poll(() => urlOf(large)).toBeDefined();
  await expect.element(image).toHaveAttribute("src", urlOf(large));
  await expect.element(failure).toBeEmptyDOMElement();
  // マウスで払うときに、画像そのものを運ぶ動きにならないように
  await expect.element(image).toHaveAttribute("draggable", "false");
});

it("大きい画像を読み終えるまでは、サムネイルを出しておく", async () => {
  const finish = loadOnDemand();
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  await show();
  await expect.element(image).not.toBeInTheDocument();
  finish("thumb", webp());
  await expect.element(image).toHaveAttribute("src", createObjectURL.mock.results[0]?.value);
  finish("large", webp());
  await expect.poll(() => createObjectURL).toHaveBeenCalledTimes(2);
  await expect.element(image).toHaveAttribute("src", createObjectURL.mock.results[1].value);
});

it("大きい画像が先に読めたら、後からサムネイルが届いても、大きい画像のまま", async () => {
  const finish = loadOnDemand();
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  await show();
  finish("large", webp());
  await expect.poll(() => createObjectURL).toHaveBeenCalledOnce();
  const large = createObjectURL.mock.results[0].value;
  await expect.element(image).toHaveAttribute("src", large);
  finish("thumb", webp());
  await expect.poll(() => createObjectURL).toHaveBeenCalledTimes(2);
  await expect.element(image).toHaveAttribute("src", large);
});

it("大きい画像を読めなければ、サムネイルのまま、縮小版を出していると添えて伝える(読み上げの囲みは前から置いておく)", async () => {
  const finish = loadOnDemand();
  await show();
  await expect.element(failure).toBeEmptyDOMElement();
  const region = failure.element();
  finish("thumb", webp());
  finish("large", undefined);
  await expect
    .element(failure)
    .toHaveTextContent("画像を読み込めませんでした（縮小版を表示しています）。");
  expect(failure.element()).toBe(region);
  await expect.element(image).toBeInTheDocument();
});

describe("読めなかった知らせの位置", () => {
  // 知らせの丸い地と、その中の文の位置
  async function showFailure() {
    vi.mocked(loadImage).mockResolvedValue(undefined);
    await show();
    const message = failure.getByText("画像を読み込めませんでした。");
    await expect.element(message).toBeVisible();
    const words = document.createRange();
    words.selectNodeContents(message.element());
    return {
      box: message.element().getBoundingClientRect(),
      words: words.getBoundingClientRect(),
    };
  }

  it("画面の左右の真ん中に、文の幅だけで出す", async () => {
    await setViewport(WIDE);
    const { box, words } = await showFailure();
    expect(box.left).toBeCloseTo(WIDE.width - box.right, 0);
    expect(box.width - words.width).toBeLessThan(40);
  });

  it("文字が大きく、狭い画面で折り返すときも、画面の端に付けない", async () => {
    await setBrowserTextSize(32);
    await setViewport(NARROW);
    const { box } = await showFailure();
    expect(box.left).toBeGreaterThan(0);
    expect(box.right).toBeLessThan(NARROW.width);
  });
});

it("大きい画像を読めなかったら、読み直しを頼まれたとき(受け取れた後等)に読み直し、出せたら知らせを消す", async () => {
  const thumb = webp();
  const large = webp();
  vi.mocked(loadImage).mockImplementation(async (_memoId, _id, kind) =>
    kind === "large" ? undefined : thumb,
  );
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  await show();
  await expect.element(failure).not.toBeEmptyDOMElement();

  vi.mocked(loadImage).mockResolvedValueOnce(large);
  LoadedImage.retryFailed();
  await expect.element(failure).toBeEmptyDOMElement();
  const largeUrl =
    createObjectURL.mock.results[createObjectURL.mock.calls.findIndex(([b]) => b === large)]?.value;
  await expect.element(image).toHaveAttribute("src", largeUrl);
  // 読めていたサムネイルは読み直さない
  expect(vi.mocked(loadImage).mock.calls.filter(([, , kind]) => kind === "thumb")).toHaveLength(1);
});

it("どちらも読めなかったら、読み直しを頼まれたときに、サムネイルも読み直す", async () => {
  vi.mocked(loadImage).mockResolvedValue(undefined);
  await show();
  await expect.element(failure).toHaveTextContent("画像を読み込めませんでした。");

  vi.mocked(loadImage).mockImplementation(async (_memoId, _id, kind) =>
    kind === "thumb" ? webp() : undefined,
  );
  LoadedImage.retryFailed();
  await expect.element(image).toBeInTheDocument();
  await expect
    .element(failure)
    .toHaveTextContent("画像を読み込めませんでした（縮小版を表示しています）。");
});

it("今見ている画像でなければ(前後の画像)、読み込むが読み上げず、読めなかったことも伝えない。見ている画像になったら伝える", async () => {
  vi.mocked(loadImage).mockImplementation(async (_memoId, _id, kind) =>
    kind === "thumb" ? webp() : undefined,
  );
  const { rerender } = await show(false);
  const drawn = page.getByAltText("画像1");
  await expect.element(drawn).toBeInTheDocument();
  await expect.element(image).not.toBeInTheDocument();
  await expect.poll(() => loadImage).toHaveBeenCalledWith("m", "i", "large");
  await quietPeriod();
  await expect.element(failure).toBeEmptyDOMElement();
  await rerender({ current: true });
  await expect.element(image).toBeInTheDocument();
  await expect
    .element(failure)
    .toHaveTextContent("画像を読み込めませんでした（縮小版を表示しています）。");
});

// 印の出し方(待つ長さ・見た目)は、LoadingMark のテストで確かめている
describe("読んでいる印", () => {
  function waitLong() {
    vi.advanceTimersByTime(LOADING_DELAY_MS);
    flushSync();
  }

  it("サムネイルが読めるまでも、サムネイルを出した後も、大きい画像を読み終えるまで出しておく", async () => {
    useFakeTimeouts();
    const finish = loadOnDemand();
    await show();
    waitLong();
    expect(loadingMark.query()).not.toBeNull();
    finish("thumb", webp());
    await vi.waitUntil(() => image.query());
    expect(loadingMark.query()).not.toBeNull();
    finish("large", webp());
    await vi.waitUntil(() => !loadingMark.query());
    waitLong();
    expect(loadingMark.query()).toBeNull();
  });

  it("読めなかったら消し、読み直している間も、読めなかった知らせのままにする", async () => {
    useFakeTimeouts();
    const finish = loadOnDemand();
    await show();
    waitLong();
    finish("large", undefined);
    await vi.waitUntil(() => failure.element().textContent.trim());
    expect(loadingMark.query()).toBeNull();
    vi.mocked(loadImage).mockClear();
    LoadedImage.retryFailed();
    flushSync();
    expect(loadImage).toHaveBeenCalledWith("m", "i", "large");
    waitLong();
    expect(loadingMark.query()).toBeNull();
    expect(failure.element().textContent).toContain("画像を読み込めませんでした");
  });

  it("前後の画像では出さず、見ている画像になってから待ち始める", async () => {
    useFakeTimeouts();
    loadOnDemand();
    const { rerender } = await show(false);
    waitLong();
    expect(loadingMark.query()).toBeNull();
    await rerender({ current: true });
    expect(loadingMark.query()).toBeNull();
    waitLong();
    expect(loadingMark.query()).not.toBeNull();
  });
});

it("消えたら、作った URL を片付ける", async () => {
  vi.mocked(loadImage).mockImplementation(async () => webp());
  const createObjectURL = vi.spyOn(URL, "createObjectURL");
  const revoked = vi.spyOn(URL, "revokeObjectURL");
  const { unmount } = await show();
  await expect.poll(() => createObjectURL).toHaveBeenCalledTimes(2);
  unmount();
  expect(revoked.mock.calls.map(([url]) => url).sort()).toEqual(
    createObjectURL.mock.results.map(({ value }) => value).sort(),
  );
});
