import { SKIP_WAITING } from "#shared/build";
import { reloadPage } from "../reload";

// 新しい版に切り替える(更新ボタン。UpdateButton.svelte)。切り替えられなければ false を返す。
// Service Worker にサーバの新しい版を取りに行かせ、取り終えたら待たずに交代させ、交代したら画面を読み込み直す
// (ふつうは、新しい版は古い版の画面が全て閉じるまで待つため、利用者が全て閉じて開き直す必要があった)。
// 取りに行けない(オフライン等)・取っている途中や交代する途中で失敗したら false を返し、今の版のまま動かす。
// 交代すると、開いているほかの画面も新しい Service Worker のもとで動くが、読み込み直すのは押した画面だけにする
// (ほかの画面は、サーバとやり取りしたときに古いと分かり、更新ボタンを出す)。
// Service Worker のない所(開発サーバ)と、新しい版が見つからない所(ほかの画面が先に交代させた等)は、読み込み直すだけにする
// (どちらも、読み込み直せば新しい版が出る)
export async function updateApp(
  container: ServiceWorkerContainer | undefined = navigator.serviceWorker,
): Promise<boolean> {
  let worker: ServiceWorker | null = null;
  try {
    const registration = await container?.getRegistration();
    if (registration) worker = await fetchNewVersion(registration);
  } catch (error) {
    console.error(error);
    return false;
  }
  if (!worker) {
    reloadPage();
    return true;
  }

  // 交代し終えたら読み込み直す。画面が切り替わったこと(controllerchange)は待たない。
  // 交代できずに捨てられても、起きないだけで、失敗したと分からないため
  const activated = untilState(worker, "activated");
  worker.postMessage(SKIP_WAITING);
  try {
    await activated;
  } catch (error) {
    console.error(error);
    return false;
  }
  reloadPage();
  return true;
}

// サーバの新しい版を取りに行き、入れ終えた(交代を待っている)新しい Service Worker を返す。新しい版がなければ null。
// 取りに行けない・入れるのに失敗したら投げる
async function fetchNewVersion(
  registration: ServiceWorkerRegistration,
): Promise<ServiceWorker | null> {
  await registration.update();
  // 前に取り終えた古い版が待っている間に、もっと新しい版を取っていることがある。待っている方に交代すると、また古いと言われるため、
  // 取っている方を選ぶ。それを入れるのに失敗しても、待っている方には交代しない
  const worker = registration.installing ?? registration.waiting;
  if (worker) await untilState(worker, "installed");
  return worker;
}

// Service Worker が state になるまで待つ(既にそうなら、すぐ終える)。
// 途中で捨てられたら(入れるのに失敗した等)投げる
function untilState(worker: ServiceWorker, state: ServiceWorkerState): Promise<void> {
  return new Promise((resolve, reject) => {
    const check = () => {
      if (worker.state === state) resolve();
      else if (worker.state === "redundant")
        reject(new Error(`Service worker became redundant before ${state}`));
      else return;
      worker.removeEventListener("statechange", check);
    };
    worker.addEventListener("statechange", check);
    check();
  });
}
