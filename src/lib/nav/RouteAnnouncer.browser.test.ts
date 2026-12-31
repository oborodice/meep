import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { TRASH, categoryRoute, type Route } from "./routes";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import { NOTICE_SHOWN_MS } from "../shown-for.svelte";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { MOVED_MESSAGE, leaveDeletedCategory, takeMoved } from "../categories/deleted-elsewhere";
import RouteAnnouncer from "./RouteAnnouncer.svelte";
import { openDialog } from "../../test/open-dialog";
import { isVisuallyHidden } from "../../test/visually-hidden";

// 本物は URL を読み書きするため、置き換える。vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));

const announcement = page.getByRole("status");

beforeEach(() => {
  resetRoute();
  takeMoved();
});

function show(title = "全てのメモ") {
  return render(RouteAnnouncer, { title });
}

// 画面を移す。上の列と同じく、移った先の画面の名前を先に渡しておく
async function go(shell: Awaited<ReturnType<typeof show>>, to: Route, title: string) {
  await shell.rerender({ title });
  fakeRoute.current = to;
  await tick();
}

// 出ていないことは、待たずに見る(待つと、出ていても、読んだ名前を消す時間が過ぎて消えるため)
function text(): string {
  return announcement.element().textContent!.trim();
}

it("画面を移ったら、その画面の名前を、見せずに読み上げる(開いたときは、読まない)", async () => {
  const shell = await show();
  await tick();
  expect(text()).toBe("");
  await go(shell, categoryRoute("c1"), "買い物");
  await expect.element(announcement).toHaveTextContent("買い物");
  expect(isVisuallyHidden(announcement.element())).toBe(true);
  await go(shell, TRASH, "ゴミ箱");
  await expect.element(announcement).toHaveTextContent("ゴミ箱");
});

it("同じ画面のまま名前が変わっても(カテゴリの名前の変更)、読み上げない(移ったのではないため)", async () => {
  fakeRoute.current = categoryRoute("c1");
  const shell = await show("買い物");
  await shell.rerender({ title: "食べ物" });
  await tick();
  expect(text()).toBe("");
});

it("見ていたカテゴリがほかで消されて移ったときは、名前の代わりに訳を読む(次に移ったときは、名前に戻す)", async () => {
  fakeRoute.current = categoryRoute("c1");
  const shell = await show("買い物");
  leaveDeletedCategory();
  await go(shell, TRASH, "ゴミ箱");
  await expect.element(announcement).toHaveTextContent(MOVED_MESSAGE);
  await go(shell, categoryRoute("c1"), "買い物");
  await expect.element(announcement).toHaveTextContent("買い物");
});

it("モーダルの dialog が開いている間に移ったら、閉じてから読む(大きく見ている間に、見ていたカテゴリがほかで消された等)", async () => {
  fakeRoute.current = categoryRoute("c1");
  const shell = await show("買い物");
  const dialog = openDialog();
  leaveDeletedCategory();
  await go(shell, TRASH, "ゴミ箱");
  expect(text()).toBe("");
  dialog.close();
  await expect.element(announcement).toHaveTextContent(MOVED_MESSAGE);
});

it("囲みごと止まっている間(サインイン画面に切り替わった)に移ったら、また使えるようになってから読む", async () => {
  const shell = await show();
  shell.container.inert = true;
  await go(shell, TRASH, "ゴミ箱");
  expect(shell.container.textContent!.trim()).toBe("");
  shell.container.inert = false;
  await expect.element(announcement).toHaveTextContent("ゴミ箱");
});

describe("読んだ名前を消すまでの時間(時計は偽にする)", () => {
  // 時計を偽にする前に出しておく(出すまでを待つ道具が、時計を使うため)。読み上げの文は、待たずにその場で読む
  async function shown() {
    const shell = await show();
    useFakeTimeouts();
    return shell;
  }

  async function advance(ms: number) {
    vi.advanceTimersByTime(ms);
    await tick();
  }

  it("しばらくすると消す(上の列で名前を2度読まないように)", async () => {
    const shell = await shown();
    await go(shell, categoryRoute("c1"), "買い物");
    expect(text()).toBe("買い物");
    await advance(NOTICE_SHOWN_MS - 1);
    expect(text()).toBe("買い物");
    await advance(1);
    expect(text()).toBe("");
  });

  it("消す前にまた移ったら、新しい画面の名前を読み、前の名前の時間では消さない", async () => {
    const shell = await shown();
    await go(shell, categoryRoute("c1"), "買い物");
    await advance(NOTICE_SHOWN_MS - 1_000);
    await go(shell, TRASH, "ゴミ箱");
    expect(text()).toBe("ゴミ箱");
    await advance(1_000);
    expect(text()).toBe("ゴミ箱");
    await advance(NOTICE_SHOWN_MS - 1_000);
    expect(text()).toBe("");
  });

  it("消す前に名前を変えても、時間が来たら消す(古い名前を残さないように)", async () => {
    const shell = await shown();
    await go(shell, categoryRoute("c1"), "買い物");
    await shell.rerender({ title: "食料" });
    await advance(NOTICE_SHOWN_MS);
    expect(text()).toBe("");
  });

  it("消える前に閉じたら、消す予定も取りやめる", async () => {
    const shell = await shown();
    const before = vi.getTimerCount();
    await go(shell, categoryRoute("c1"), "買い物");
    expect(vi.getTimerCount()).toBe(before + 1);
    shell.unmount();
    expect(vi.getTimerCount()).toBe(before);
  });
});
