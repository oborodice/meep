import { deleteDB, openDB } from "idb";
import { IMAGE_KINDS, type ImageKind } from "../image";
import { SECOND_MS } from "../time";
import { inTime } from "../time-limit";
import { listeners } from "./listeners";
import {
  DB_VERSION,
  toStoredImage,
  type MeepDB,
  type StoredImage,
  type Synced,
  type SyncedStore,
} from "./schema";

// 接続を閉じたか(新しい版・サインアウトに譲った)。閉じた後の書き込みは、全て失敗する(Service Worker は、次に使うときに開き直す)
let yielded = false;
// 画面が、閉じた後の書き込みの失敗を、書き直さず、知らせないために使う。
// 閉じる前に書けていなかったものを、書けていないままと伝え続けるのにも使う(sync-status.svelte.ts)。
// ほかのタブのサインアウトに譲ったときは、譲ったことをすぐには知らせない(onYielded)ため、こちらで確かめる
export function isClosed(): boolean {
  return yielded;
}

// 新しい版に譲ったこと・サインアウトでデータベースを消せなかったことを知らせる先(画面は「画面が古い」にし、書くのを止める)
const yieldedListeners = listeners();
// 譲ったことを知らせたか。後から登録した先にも、すぐ知らせる
// (起動したときに新しい版で開けなかったことは、画面の同期を始める前に分かることがあるため)
let yieldNotified = false;
export function onYielded(listener: () => void): void {
  yieldedListeners.add(listener);
  if (yieldNotified) listener();
}
function notifyYielded(): void {
  yieldNotified = true;
  yieldedListeners.notify();
}

export const DB_NAME = "meep";

// 開くのを待つ長さ。過ぎたら、開けなかったことにする(黙って待ち続けると、書いたものが保存されないことに気付けないため)。
// サインアウトで消すのを、止められたタブが待たせている間は、そのタブが閉じるまで開けない(deleteDatabase)
export const OPEN_WAIT_MS = 10 * SECOND_MS;

// 開くのを待ちきれなかったことを表す(OPEN_WAIT_MS)。止められたタブが待たせていることがある
export class OpenTimedOutError extends Error {
  constructor() {
    super("Opening the database took too long");
    this.name = "OpenTimedOutError";
  }
}

// 譲った後に、次に使うときに開き直すか(Service Worker だけ。reopenAfterYielding)
let reopens = false;
// 譲ったのではなく、ブラウザに接続を閉じられたか(サイトのデータを消した・ブラウザの不調等)、開けなかったか。
// 画面でも、次に使うときに開き直す
let lost = false;
let db = open();

// Service Worker が初めに呼ぶ。譲った後も、次に使うときに開き直す。
// Service Worker は、打った内容を持たず、画面のように読み込み直されることもないため。
// 開き直さないと、ブラウザに止められるまで、裏での送信が閉じた接続で失敗し続ける
// (画面は開き直さない。古いタブが、サインアウトで消したメモ等を書き戻さないように)。
// 開き直せるのは、サインアウトで消された後だけ(空のデータベースを作り直す)。新しい版に譲った後は、
// データベースがこの版より新しくなっているため、開き直しても失敗する(新しい Service Worker に替わるまで)
export function reopenAfterYielding(): void {
  reopens = true;
}

// 付けた画像の中身を、バイト列に読み終えるまで(readImages)。読むのはトランザクションを作る前
// (作った後に待つと、その間にトランザクションが終わってしまうため)
let imagesRead: Promise<void> = Promise.resolve();

// 今の接続。ブラウザに閉じられた後なら(Service Worker では、譲った後でも)、開き直す。画面は、譲った後は開き直さない
export function currentDb(): ReturnType<typeof open> {
  if (yielded ? reopens : lost) {
    db = open();
    yielded = false;
    lost = false;
  }
  return db;
}

// 付けた画像を読み終えるまで待たせる。後から呼んだ読み書きが、その画像を書く前に動かないように(呼んだ順に動く)
export function connection(): ReturnType<typeof open> {
  const current = currentDb();
  return imagesRead.then(() => current);
}

function open() {
  const opening = openDB<MeepDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      // 回しながら消すため、先に名前の一覧を写しておく
      for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name);
      db.createObjectStore("memos", { keyPath: "id" });
      db.createObjectStore("categories", { keyPath: "id" });
      db.createObjectStore("images", { keyPath: ["id", "kind"] });
      db.createObjectStore("outbox", { keyPath: "id" });
      db.createObjectStore("meta");
    },
    // 新しい版がこのデータベースを開こうとしたら、こちらの接続を閉じて譲る。
    // 古いタブや Service Worker が開いたままだと、新しい版の作り直しが待たされるため。閉じた側は、次に開いたときに新しい版で動く。
    // 閉じた後に打った内容は保存できないため、譲ったことを知らせる(黙って消えないように)
    // ほかのタブのサインアウトが消すとき(blockedVersion が null)は、まだ知らせない。消したタブがサインインの印を消し、
    // このタブは読み込み直すため(session.svelte.ts)、知らせると、その間だけ「新しいバージョンがあります」が出てしまう。
    // しばらく読み込み直されなければ(消せなかった)、新しい版と同じく知らせる(書き込みが失敗し続けるため)
    blocking(_, blockedVersion) {
      if (blockedVersion === null) {
        yieldToSignOut();
        return;
      }
      yielded = true;
      notifyYielded();
      void closeConnection();
    },
    // ここで開き直すと、ブラウザがまだ閉じている途中で失敗するため(Chromium で確かめた)、次に使うときに開き直す
    terminated() {
      connectionLost();
    },
  });
  const opened = inTime(opening, OPEN_WAIT_MS, () => {
    // 遅れて開いた接続は使わない(次に使うときに開き直すため。残すと、新しい版を待たせる)。
    // 遅れて失敗しても、もう待ちきれなかったことにしている
    void opening.then(
      (late) => late.close(),
      () => {},
    );
    throw new OpenTimedOutError();
  });
  // 既に新しい版になっていたら(新しい版の Service Worker が、交代を待つ間に開いた後に、古い画面を読み込み直した等)、
  // 新しい版に譲ったときと同じく知らせる。読み込みの失敗として知らせると、読み込み直しても同じ失敗を繰り返すため
  // (古いと知らせれば、更新ボタンから新しい版に替われる)
  opened.catch((error: unknown) => {
    if (error instanceof DOMException && error.name === "VersionError") {
      yielded = true;
      notifyYielded();
    } else connectionLost();
  });
  return opened;
}

export async function getByIds<S extends SyncedStore>(
  storeName: S,
  ids: readonly string[],
): Promise<Synced[S][]> {
  const store = (await connection()).transaction(storeName).store;
  const rows = await Promise.all(ids.map((id) => store.get(id)));
  // ストアの名前から、入れる形を型で引けないため
  return rows.filter((row) => row !== undefined) as Synced[S][];
}

// トランザクションの中の書き込み(work)を、トランザクションが終わるまで待ち、work の結果を返す。
// 途中で失敗する(トランザクションが取り消される)と、書き込みも tx.done も失敗する。
// 書き込みの失敗で先に抜けると tx.done の失敗を誰も受けず、処理されなかったエラーになるため、両方を一緒に待つ
export async function untilDone<T>(
  tx: { done: Promise<void> },
  work: () => Promise<T>,
): Promise<T> {
  const [result] = await Promise.all([work(), tx.done]);
  return result;
}

// 消し終えるのを待つ長さ。止まったタブがなければ、メモ3000件・画像200MB でも 0.2 秒ほどで終わる
// (PC の Chromium で測った。遅いスマホのために、長めに取る)
export const DELETE_WAIT_MS = 10 * SECOND_MS;

// 全部のストアを空にし、できたかを返す(できなくても、データベースごと消せればよいため、投げない)
async function emptyStores(): Promise<boolean> {
  try {
    const current = await db;
    const tx = current.transaction(current.objectStoreNames, "readwrite");
    await untilDone(tx, () =>
      Promise.all(Array.from(tx.objectStoreNames, (name) => tx.objectStore(name).clear())),
    );
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

// 端末に保存したものを、データベースごと全部消す(サインアウトしたとき)。
// 中身を空にするだけでは、ほかのタブ(・Service Worker)が、消した後に保存を待っていたメモ等を書き戻せるため、
// ほかの接続には、新しい版のときと同じく譲って閉じてもらい(blocking)、閉じ終えてから消す。このタブの接続も閉じる
// (この後の書き込みは失敗するが、読み込み直す前のため、失敗としては知らせない)。
// 先に中身も空にするのは、ブラウザに止められているタブが接続を閉じず、待つ間に画面がなくなると、消すのが取りやめになることがあるため。
// 空にできていれば、データベースが消えるのは待ちきれなくてよい(そのタブが閉じるまで、読み込み直した後も開けないことはある。OPEN_WAIT_MS)。
// 空にもできず、消せもしなかったときは、読み込み直さず、この後の書き込みが黙って失敗し続けるため、新しい版に譲ったときと同じく知らせる
// (画面は古いことにして、書くのを止め、読み込み直して開き直すよう促す)
export async function deleteDatabase(): Promise<void> {
  yielded = true;
  tellTabsWithoutConnection();
  try {
    let emptied = false;
    const deleting = emptyStores().then(async (done) => {
      emptied = done;
      await closeConnection();
      await deleteDB(DB_NAME);
    });
    await inTime(deleting, DELETE_WAIT_MS, () => {
      if (!emptied) throw new Error("Another tab has kept the database open for too long");
    });
  } catch (error) {
    notifyYielded();
    throw error;
  }
}

// ほかのタブがサインアウトしたと分かったら、読み込み直す前に呼び、この後は保存しない。
// ふだんは、消されるときに譲って閉じている(blocking)。その前にブラウザに接続を閉じられていたタブが、消す知らせ(DELETING_CHANNEL)を
// 受け取る前に開き直していても、画面がなくなる直前の保存等で、消したデータベースに書かないため
export function closeAfterSignOut(): void {
  yielded = true;
  void closeConnection();
}

// 今の接続を閉じる(currentDb() は、開き直すことがあるため、使わない)。開けなかったなら、閉じるものがない
function closeConnection(): Promise<void> {
  return db.then(
    (db) => db.close(),
    () => {},
  );
}

// サインアウトでデータベースを消し始めることを、ブラウザに接続を閉じられたほかのタブに伝える知らせの名前
const DELETING_CHANNEL = "meep-db-deleting";
function tellTabsWithoutConnection(): void {
  const channel = new BroadcastChannel(DELETING_CHANNEL);
  channel.postMessage(null);
  channel.close();
}

let deletingChannel: BroadcastChannel | undefined;

// ブラウザに接続を閉じられた・開けなかった。次に使うときに開き直す(currentDb)。
// 接続のないタブは、消すときに譲るよう頼まれない(blocking が呼ばれない)ため、知らせで受け取って譲る。
// 譲らないと、消し終わるまで開き直せず、打ったものが黙って保存されない。消し終わると、消したデータベースを作り直して書いてしまう
function connectionLost(): void {
  lost = true;
  if (deletingChannel) return;
  deletingChannel = new BroadcastChannel(DELETING_CHANNEL);
  deletingChannel.addEventListener("message", yieldToSignOut);
}

// ほかのタブのサインアウトに譲り、接続を閉じる。消し終えれば読み込み直されるため、しばらくは知らせない(blocking)。
// 読み込み直されなければ、消せなかったことにする(書いたものが、黙って失われ続けないように)
function yieldToSignOut(): void {
  yielded = true;
  setTimeout(notifyYielded, DELETE_WAIT_MS);
  void closeConnection();
}

// 書き込む前に、画像の中身を読み始める。後から呼んだ読み書き(メモの追加・書きかけの削除等)が、読む間に先に動かないようにする
// (消した書きかけを書き戻す等)。connection() が読み終えるまで待つため、返す Promise をトランザクションの中で待ってもよい
// (もう読み終えていて、待ってもトランザクションは終わらない)。待つのは、そこで何かを消す・書く前にする
// (中身を読めずに失敗しても、トランザクションは取り消されず、先に頼んだ削除等だけが残るため)
export function readImages(
  images: readonly ({ id: string } & Readonly<Record<ImageKind, Blob>>)[],
): Promise<StoredImage[]> {
  const stored = Promise.all(
    images.flatMap((image) =>
      IMAGE_KINDS.map((kind) => toStoredImage(image.id, kind, image[kind])),
    ),
  );
  // 読めなくても、ほかの読み書きは止めない(失敗は、呼んだ側の書き込みで知らせる)。先に読み始めた画像は、待たせたままにする。
  // 結果は捨てる(持ち続けると、付けた全ての画像の中身が、読み込み直すまでメモリに残るため)
  imagesRead = Promise.allSettled([imagesRead, stored]).then(() => {});
  return stored;
}
