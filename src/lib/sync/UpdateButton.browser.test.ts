import { expect, it, onTestFinished, vi } from "vitest";
import { silenceErrors } from "#shared/test/console";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { updateApp } from "./update";
import UpdateButton from "./UpdateButton.svelte";
import { quietPeriod } from "../../test/wait";
import { spinner } from "../../test/placement";

// 切り替える処理を置き換え、押したときに呼ぶか・結果をどう出すかを見る(切り替え方は update のテストで確かめている)
vi.mock("./update", () => ({ updateApp: vi.fn() }));
// 本物の切り替えを使うテストで、テストの画面ごと読み込み直さないように
vi.mock("../reload", () => ({ reloadPage: vi.fn() }));

const button = page.getByRole("button", { name: "更新する" });
const failure = page.getByText("更新できませんでした。通信の状態を確認し、再度試してください。");

// 終わるまで待たせる切り替え。返した finish で、切り替えられたかを決めて終わらせる
function pendingUpdate() {
  let finish!: (ok: boolean) => void;
  vi.mocked(updateApp).mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  // mockImplementation は次のテストに残るため、戻す
  onTestFinished(() => {
    vi.mocked(updateApp).mockReset();
  });
  return (ok: boolean) => finish(ok);
}

it("押したら新しい版に切り替え、切り替えている間は押せず、回る印を出し、読み上げには待っていると伝える", async () => {
  pendingUpdate();
  await render(UpdateButton);
  expect(spinner(button.element())).toBeNull();
  await button.click();
  expect(updateApp).toHaveBeenCalledOnce();
  await expect.element(button).toBeDisabled();
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  expect(spinner(button.element())!.getBoundingClientRect().width).toBeGreaterThan(0);
});

it("回る印は、周りの文言と同じ色(押せない間も文字は薄くならないため)", async () => {
  pendingUpdate();
  const { container } = await render(UpdateButton);
  // 置く所の文言の色(失敗の知らせの赤等)
  container.style.color = "rgb(200, 0, 0)";
  await button.click();
  expect(getComputedStyle(spinner(button.element())!).color).toBe("rgb(200, 0, 0)");
});

it("切り替えている間も、文字と読み上げの名前は「更新する」のまま(置く所はすぐ読む囲みの中で、変えると知らせ全体を読み直すため)", async () => {
  pendingUpdate();
  await render(UpdateButton);
  await button.click();
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  expect(button.element().textContent!.trim()).toBe("更新する");
  await expect.element(button).toHaveAccessibleName("更新する");
});

it("ほかのものの裏に隠れている間(covered)は、Tab で選べない", async () => {
  const { rerender } = await render(UpdateButton, { covered: true });
  await expect.element(button).toHaveAttribute("tabindex", "-1");
  await rerender({ covered: false });
  await expect.element(button).not.toHaveAttribute("tabindex");
});

it("切り替えている間も、選択はボタンに残し、押しても重ねて切り替えない(disabled にすると、選択がページへ外れ、キーボードで続けられないため)", async () => {
  pendingUpdate();
  await render(UpdateButton);
  await button.click();
  await expect.element(button).toBeDisabled();
  await quietPeriod();
  await expect.element(button).toHaveFocus();
  await button.click({ force: true });
  expect(updateApp).toHaveBeenCalledOnce();
});

it("ボタンの要素を、使う側に渡す(画面が古くなったときに、ボタンを選ぶため)", async () => {
  let element: HTMLButtonElement | undefined;
  // 受け取り方(bind)を本物と同じにするため、渡す値を作り直さずにそのまま渡す
  await render(UpdateButton, {
    get element() {
      return element;
    },
    set element(value) {
      element = value;
    },
  });
  expect(element).toBe(button.element());
});

it("文の一部に見えるよう、背景のない下線付きの文字にし、色は周りに合わせ、途中で折り返さない", async () => {
  const { container } = await render(UpdateButton);
  container.style.color = "rgb(200, 0, 0)";
  const style = getComputedStyle(button.element());
  expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
  expect(style.textDecorationLine).toBe("underline");
  expect(style.color).toBe("rgb(200, 0, 0)");
  expect(style.whiteSpace).toBe("nowrap");
});

it("切り替えている間は、下線を消し、指の形のカーソルにしない(押せないと見て分かるように)", async () => {
  pendingUpdate();
  await render(UpdateButton);
  await button.click();
  await expect.element(button).toBeDisabled();
  await userEvent.hover(button, { force: true });
  const style = getComputedStyle(button.element());
  expect(style.textDecorationLine).toBe("none");
  expect(style.cursor).toBe("default");
});

it("切り替えられたら、読み込み直すまで押せないままにする", async () => {
  const finish = pendingUpdate();
  await render(UpdateButton);
  await button.click();
  finish(true);
  // 押したときの処理が、結果を受け取り終えるのを待つ(待たないと、受け取る前の押せない状態を見てしまう)。受け取った後も押せないままか
  await quietPeriod();
  await expect.element(button).toBeDisabled();
  await expect.element(failure).not.toBeInTheDocument();
});

it("切り替えられなければ、通信の状態を確かめるよう伝え、もう一度押せるようにする", async () => {
  const finish = pendingUpdate();
  await render(UpdateButton);
  await button.click();
  finish(false);
  await expect.element(failure).toBeVisible();
  await expect.element(button).toBeEnabled();
  await expect.element(button).toHaveAttribute("aria-busy", "false");
  expect(spinner(button.element())).toBeNull();
});

it("失敗の文には、読み上げの囲みを付けない(置く所の囲みが読むため。付けると2回読む)", async () => {
  const finish = pendingUpdate();
  await render(UpdateButton);
  await button.click();
  finish(false);
  await expect.element(failure).toBeVisible();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});

it("もう一度押したら、前の失敗の知らせを消す", async () => {
  const finish = pendingUpdate();
  await render(UpdateButton);
  await button.click();
  finish(false);
  await expect.element(failure).toBeInTheDocument();
  await button.click();
  await expect.element(failure).not.toBeInTheDocument();
});

it("交代する途中で新しい版が捨てられたら、押せないままにせず、失敗を伝える", async () => {
  silenceErrors();
  // 本物の切り替えに、交代を頼むと捨てられる Service Worker を渡す
  const worker = Object.assign(new EventTarget(), {
    state: "installed" as ServiceWorkerState,
    postMessage() {
      worker.state = "redundant";
      worker.dispatchEvent(new Event("statechange"));
    },
  });
  const registration = { waiting: worker, installing: null, update: async () => {} };
  const container = { getRegistration: async () => registration };
  const actual = await vi.importActual<typeof import("./update")>("./update");
  vi.mocked(updateApp).mockImplementation(() =>
    actual.updateApp(container as unknown as ServiceWorkerContainer),
  );
  onTestFinished(() => {
    vi.mocked(updateApp).mockReset();
  });
  await render(UpdateButton);
  await button.click();
  await expect.element(failure).toBeVisible();
  await expect.element(button).toBeEnabled();
});
