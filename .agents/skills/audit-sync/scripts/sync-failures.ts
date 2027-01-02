// 同期の失敗のうち、ほかの監査も使う道具(../../../project/audit/scripts/failures.ts)にないものを、本物の画面で起こす。使い方は ../trying-out.md
import type { BrowserContext, Page } from "playwright";
import { devtoolsOf } from "../../../project/audit/scripts/app.ts";
import { intercept, type UrlPattern } from "../../../project/audit/scripts/failures.ts";

// shared/send.ts の SYNC_TAG と同じ(拡張子のない import があり、Node.js では読み込めないため、書き写す)
const SYNC_TAG = "outbox";

// 通信の失敗。返す関数を呼ぶと、元に戻す

// サーバに届かない
export const loseRequests = (device: BrowserContext, url: UrlPattern) =>
  intercept(device, url, (route) => route.abort());

// サーバは処理したのに、応答が届かない
export const loseAnswers = (device: BrowserContext, url: UrlPattern) =>
  intercept(device, url, async (route) => {
    await route.fetch();
    await route.abort();
  });

// タブ・端末の都合。ヘッドレスのブラウザでは、ほかのタブを開いても裏に回らず、自分では止まらないため、こちらで起こす

// 裏に回す・表に戻す(本物と同じ知らせを送る)。audit-performance のスキルにも同じ役目のものがある: ここは、ほかのスキルなしで動くように
export const setVisibility = (tab: Page, state: DocumentVisibilityState) =>
  tab.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    Object.defineProperty(document, "hidden", { value: state === "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  }, state);

// 1度にさせる計算の回数。使った CPU の時間が変わればよく、数に決まりはない(時間で決めると、時計を差し替えたタブで終わらない)
const BUSY_LOOPS = 2e7;

// タブを動かしているプロセスの番号。使った CPU の時間が、タブの言う値と、いつも同じもの
async function processOf(tab: Page): Promise<number> {
  const system = await tab.context().browser()!.newBrowserCDPSession();
  const devtools = await devtoolsOf(tab);
  await devtools.send("Performance.enable");
  const cpuTimeOfTab = async () => {
    const { metrics } = await devtools.send("Performance.getMetrics");
    return metrics.find(({ name }) => name === "ProcessTime")!.value;
  };
  const measure = async () => {
    await tab.evaluate((loops) => {
      let sum = 0;
      for (let i = 0; i < loops; i++) sum += Math.sqrt(i);
      return sum;
    }, BUSY_LOOPS);
    const before = await cpuTimeOfTab();
    const { processInfo } = await system.send("SystemInfo.getProcessInfo");
    const after = await cpuTimeOfTab();
    return processInfo
      .filter(({ type, cpuTime }) => type === "renderer" && before <= cpuTime && cpuTime <= after)
      .map(({ id }) => id);
  };
  // ほかのタブも、たまたま同じ値になる。見分けが付くまで測り直す
  let found = await measure();
  while (found.length > 1) {
    const again = await measure();
    found = found.filter((id) => again.includes(id));
  }
  await system.detach();
  if (found.length === 0) throw new Error("Can't tell which process runs the tab");
  return found[0];
}

// ブラウザが止めたタブ(スマホで裏に回った等)。ロックや接続を持ったまま、何も動かなくなる。返す関数を呼ぶと、続きから動き、
// 止めている間に届いた知らせも受け取る。止めている間は、そのタブにも端末にも、何も頼めない(evaluate・setOffline・route 等は、動かすまで終わらない)。
// 同じ端末で、一度に止められるタブは1つ。
// プロセスごと止める。開発者ツールの Debugger.pause では、止めている間に BroadcastChannel で届いた知らせが失われ、
// アプリの間違いに見えたため。同じプロセスで動く Service Worker も、一緒に止まる
export async function suspend(tab: Page): Promise<() => void> {
  const id = await processOf(tab);
  for (const other of tab.context().pages())
    if (other !== tab && (await processOf(other)) === id)
      throw new Error("Another tab runs in the same process");
  const resume = () => {
    process.off("exit", resume);
    process.kill(id, "SIGCONT");
  };
  // スクリプトが途中で終わっても、止まったプロセスを残さない
  process.on("exit", resume);
  process.kill(id, "SIGSTOP");
  return resume;
}

// 落ちたタブ。閉じるとき(tab.close())と違い、離れる前の保存(pagehide)も動かない
export async function crash(tab: Page): Promise<void> {
  const devtools = await devtoolsOf(tab);
  const crashed = tab.waitForEvent("crash");
  devtools.send("Page.crash").catch(() => {});
  await crashed;
  // 落ちたタブが残っていると、その端末の setOffline 等が失敗する
  await tab.close();
}

// 保存されるものの種類(開発者ツールの Storage.StorageType の名前)。all は、下の全てのほかも含む
type StorageKind =
  | "all"
  | "cache_storage"
  | "cookies"
  | "indexeddb"
  | "local_storage"
  | "service_workers";

// ブラウザが端末のデータを消す(長く使わなかった・容量が足りない)。開いているタブの画面は、そのまま残る
export async function clearStorage(tab: Page, kind: StorageKind): Promise<void> {
  const devtools = await devtoolsOf(tab);
  await devtools.send("Storage.clearDataForOrigin", {
    origin: new URL(tab.url()).origin,
    storageTypes: kind,
  });
}

// ブラウザが Service Worker を起こして送らせる(Background Sync)。アプリのタブが1つもなくても動く。
// 頼んだだけで返るため、送り終えたかはサーバで見る。頼んだ空のタブは閉じない(閉じると、起こすのも取り消される)
export async function wakeServiceWorker(device: BrowserContext, url: string): Promise<void> {
  const blank = await device.newPage();
  const devtools = await devtoolsOf(blank);
  const registered = new Promise<string>((resolve) => {
    devtools.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      const found = registrations.find(({ scopeURL }) => scopeURL.startsWith(url));
      if (found) resolve(found.registrationId);
    });
  });
  await devtools.send("ServiceWorker.enable");
  await devtools.send("ServiceWorker.dispatchSyncEvent", {
    origin: url,
    registrationId: await registered,
    tag: SYNC_TAG,
    lastChance: false,
  });
}
