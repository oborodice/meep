import { beforeEach, describe, expect, it, vi } from "vitest";
import { SKIP_WAITING } from "#shared/build";
import { silenceErrors } from "#shared/test/console";
import { reloadPage } from "../reload";
import { updateApp } from "./update";

vi.mock("../reload", () => ({ reloadPage: vi.fn() }));

// 本物の Service Worker は、テストの中では入れられないため、使う分だけを持つ偽物にする。
// 状態(state)を変えると、本物と同じく statechange を知らせる
class FakeWorker extends EventTarget {
  state: ServiceWorkerState;
  constructor(state: ServiceWorkerState) {
    super();
    this.state = state;
  }
  postMessage = vi.fn((message: unknown) => {
    // 交代を頼まれたら、本物と同じく、交代している途中を経て交代し終える
    if (message === SKIP_WAITING) {
      this.setState("activating");
      this.setState("activated");
    }
  });
  setState(state: ServiceWorkerState): void {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

// 登録。update で新しい版を取りに行ったときの結果は、テストごとに決める
class FakeRegistration {
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  update = vi.fn(async () => {});
}

let registration: FakeRegistration;
let container: { getRegistration: () => Promise<FakeRegistration | undefined> };
const reload = vi.mocked(reloadPage);

function update(): Promise<boolean> {
  return updateApp(container as unknown as ServiceWorkerContainer);
}

beforeEach(() => {
  registration = new FakeRegistration();
  container = { getRegistration: async () => registration };
});

describe("新しい版が見つかったとき", () => {
  it("取り終えて待っている版に交代を頼み、交代し終えたら読み込み直す", async () => {
    const worker = new FakeWorker("installed");
    registration.update.mockImplementation(async () => {
      registration.waiting = worker;
    });
    await expect(update()).resolves.toBe(true);
    expect(worker.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it("取っている途中なら、取り終えるのを待ってから交代を頼む", async () => {
    const worker = new FakeWorker("installing");
    registration.update.mockImplementation(async () => {
      registration.installing = worker;
    });
    const result = update();
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalled());
    expect(worker.postMessage).not.toHaveBeenCalled();

    worker.setState("installed");
    await expect(result).resolves.toBe(true);
    expect(worker.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it("前に取った版が待っていても、もっと新しい版を取っている途中なら、そちらを待って交代を頼む(1回押せば、一番新しい版になるように)", async () => {
    const older = new FakeWorker("installed");
    const newest = new FakeWorker("installing");
    registration.waiting = older;
    registration.update.mockImplementation(async () => {
      registration.installing = newest;
    });
    const result = update();
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalled());
    expect(newest.postMessage).not.toHaveBeenCalled();

    newest.setState("installed");
    await expect(result).resolves.toBe(true);
    expect(newest.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
    expect(older.postMessage).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("交代し終える前は、読み込み直さない(古い版のまま読み込み直さないように)", async () => {
    const worker = new FakeWorker("installed");
    worker.postMessage.mockImplementation(() => worker.setState("activating"));
    registration.waiting = worker;
    const result = update();
    await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalled());
    expect(reload).not.toHaveBeenCalled();

    worker.setState("activated");
    await expect(result).resolves.toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe("切り替えられないとき", () => {
  it("交代する途中で捨てられたら、失敗を返し、読み込み直さない(押せないままにならず、古い版のまま読み込み直さないように)", async () => {
    silenceErrors();
    const worker = new FakeWorker("installed");
    worker.postMessage.mockImplementation(() => worker.setState("redundant"));
    registration.waiting = worker;
    await expect(update()).resolves.toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("取りに行けなければ(オフライン等)、失敗を返し、読み込み直さない", async () => {
    silenceErrors();
    registration.update.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(update()).resolves.toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("登録を調べられなければ、失敗を返し、読み込み直さない(押せないままにならないように)", async () => {
    silenceErrors();
    container.getRegistration = async () => {
      throw new DOMException("The document is in an invalid state.", "InvalidStateError");
    };
    await expect(update()).resolves.toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("取っている途中で失敗したら、失敗を返し、読み込み直さない", async () => {
    silenceErrors();
    const worker = new FakeWorker("installing");
    registration.update.mockImplementation(async () => {
      registration.installing = worker;
    });
    const result = update();
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalled());
    worker.setState("redundant");
    await expect(result).resolves.toBe(false);
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("もっと新しい版を入れるのに失敗したら、前に取った版が待っていても交代せず、失敗を返す(交代しても、また古いと言われるため)", async () => {
    silenceErrors();
    const older = new FakeWorker("installed");
    const newest = new FakeWorker("installing");
    registration.waiting = older;
    registration.update.mockImplementation(async () => {
      registration.installing = newest;
    });
    const result = update();
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalled());
    newest.setState("redundant");
    await expect(result).resolves.toBe(false);
    expect(older.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("読み込み直すだけのとき", () => {
  it("新しい版が見つからなければ(ほかの画面が先に交代させた等)、読み込み直す", async () => {
    await expect(update()).resolves.toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("Service Worker が登録されていなければ(開発サーバ)、読み込み直す", async () => {
    container.getRegistration = async () => undefined;
    await expect(update()).resolves.toBe(true);
    expect(registration.update).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("Service Worker に対応していないブラウザでも、読み込み直す", async () => {
    vi.stubGlobal("navigator", {});
    await expect(updateApp()).resolves.toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });
});
