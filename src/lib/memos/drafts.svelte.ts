import {
  deleteDraft,
  getDrafts,
  putDraft,
  takeOverDraft,
  type DraftImage,
  type StoredDraft,
} from "#shared/db";
import { categories } from "../categories/categories.svelte";
import { cancelRetry, writeWithRetry } from "../storage/retry-write";
import { heldIds } from "../storage/shared-locks";
import { Draft } from "./draft.svelte";

// 書く欄の書きかけ。画面を移っても、読み込み直しても(更新・ブラウザが落ちた等)なくさないように、このタブで持ち、端末にも残す。
// サインアウトすると、端末のデータと一緒に消える(ほかのタブで打っていても、接続が閉じていて書き戻せない。shared/db/connection.ts)。
//
// 書きかけは、書いたタブのもの。ほかのタブには出さない(同じ書きかけを2つのタブで直すと、片方の内容が消えるため)。
// 閉じた・読み込み直したタブのものは、次に開いた書く欄が引き取る(claim)。
// 書きかけの本文と画像は、手が止まるのを待たずに保存する(いつ落ちても、ほとんど残るように)。
// ただし、サーバから受け取ったものを書き込んでいる間は、終わるのを待つ(たくさん受け取ると数秒かかり、その間に落ちると残らない)

// このタブの印。タブが開いている間、この名前のロックを持つ(閉じた・落ちたら外れるため、持ち主のいない書きかけだと分かる)
const owner = crypto.randomUUID();
const TAB_LOCK = "meep-tab:";
void navigator.locks.request(TAB_LOCK + owner, () => new Promise(() => {}));

// このタブの書きかけと、保存をやめる関数。1つの画面に、2つ以上あることもある(引き取った・カテゴリが消えて移ってきた)
const own = new Map<Draft, () => void>();
// 端末に残っているかもしれない書きかけの ID(空にしたら消すため)と、もう残した画像の ID(打つたびに書き直さないため)
const stored = new Set<string>();
const storedImages = new Set<string>();

// その画面の書く欄に出す書きかけか。カテゴリが消えたものは、中のメモと同じく、全てのメモに出す
function belongsTo(categoryId: string | null, draft: Pick<Draft, "categoryId">): boolean {
  if (draft.categoryId === categoryId) return true;
  return categoryId === null && draft.categoryId !== null && categories.missing(draft.categoryId);
}

// 最後に書いたものから順に
const newestFirst = <T extends { updatedAt: number }>(drafts: T[]): T[] =>
  drafts.toSorted((a, b) => b.updatedAt - a.updatedAt);

function toImages(draft: Draft): DraftImage[] {
  return draft.attachments.items.map(({ id, image }) => ({ id, ...image }));
}

function store(draft: Draft): void {
  const { id } = draft;
  if (draft.empty && !stored.has(id)) return;
  stored.add(id);
  draft.updatedAt = Date.now();
  writeWithRetry(id, async () => {
    if (draft.empty) return deleteDraft(id);
    const images = toImages(draft);
    const written = await putDraft(
      {
        id,
        owner,
        categoryId: draft.categoryId,
        body: draft.body,
        images: images.map(({ id, width, height, type }) => ({ id, width, height, type })),
        updatedAt: draft.updatedAt,
      },
      images.filter((image) => !storedImages.has(image.id)),
    );
    if (written) for (const image of images) storedImages.add(image.id);
    return written;
  });
}

// 書きかけの中身を、変わったかを比べられる形にする
function contentOf({ id, body, attachments }: Draft): string {
  return [id, ...attachments.items.map((item) => item.id), body].join("\n");
}

// 変わるたびに保存する。書く欄が消えた後に縮め終えた画像も残すため、書く欄ではなくここで見張る
function keep(draft: Draft): void {
  let kept = contentOf(draft);
  const stop = $effect.root(() => {
    $effect(() => {
      const content = contentOf(draft);
      if (content === kept) return;
      kept = content;
      store(draft);
    });
  });
  own.set(draft, stop);
}

// 開いていないタブの書きかけ
async function abandoned(): Promise<StoredDraft[]> {
  const all = await getDrafts();
  if (all.length === 0) return [];
  const openTabs = await heldIds(TAB_LOCK);
  return all.filter((draft) => draft.owner !== owner && !openTabs.has(draft.owner));
}

// このタブの書きかけから、その画面に出すものを選び、その画面のものにする(カテゴリが消えて移ってきたものは、ここで未分類になる)。
// 2つ以上あれば、最後に書いたもの。moved なら、ほかのカテゴリが消えて移ってきたものだけから選ぶ
function pick(categoryId: string | null, moved = false): Draft | undefined {
  // ほかの画面にいる間に画像を縮められなかったものは、空でも出す(付けられなかったと伝えるため)
  const mine = [...own.keys()].filter(
    (draft) =>
      (!draft.blank || draft.attachments.errors.length > 0) &&
      belongsTo(categoryId, draft) &&
      !(moved && draft.categoryId === categoryId),
  );
  const [found] = newestFirst(mine);
  if (found) found.categoryId = categoryId;
  return found;
}

// 引き取りは、1つずつ行う。引き取っている間に、書く欄が消えてまたできたら(画面を移ってすぐ戻った)、
// 後の書く欄が、先に引き取り終えたものを受け取れるように
let claiming: Promise<unknown> = Promise.resolve();

async function claimNext(categoryId: string | null, moved: boolean): Promise<Draft | undefined> {
  const picked = pick(categoryId, moved);
  if (picked) return picked;
  try {
    const left = (await abandoned()).filter(
      (draft) => belongsTo(categoryId, draft) && !(moved && draft.categoryId === categoryId),
    );
    for (const found of newestFirst(left)) {
      const taken = await takeOverDraft(found, owner);
      // ほかのタブが先に引き取った(ブラウザを開き直して、タブが一度に開いたとき等)
      if (!taken) continue;
      const draft = new Draft(categoryId);
      draft.restore(taken.draft, taken.images);
      stored.add(draft.id);
      for (const { id } of taken.images) storedImages.add(id);
      keep(draft);
      return draft;
    }
    return undefined;
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

export const drafts = {
  // その画面(categoryId。null なら全てのメモ)の書く欄に出す書きかけ。2つ以上あれば、最後に書いたもの。なければ空のもの
  open(categoryId: string | null): Draft {
    const picked = pick(categoryId);
    if (picked) return picked;
    const draft = new Draft(categoryId);
    keep(draft);
    return draft;
  },

  // 閉じた・読み込み直したタブが残した、その画面の書きかけを、1つ引き取る(2つ以上あれば、最後に書いたもの)。なければ undefined。
  // 画面を開いたときと、消えたカテゴリのものか見分けられるようになるたびに呼ぶ(MemoForm.svelte。このタブのものも、消えて移ってくる)。
  // 後の方では moved を渡し、カテゴリが消えて移ってきたものだけを引き取る(前からあった書きかけが、書こうとしている欄に急に出ないように)
  claim(
    categoryId: string | null,
    { moved = false }: { moved?: boolean } = {},
  ): Promise<Draft | undefined> {
    const claimed = claiming.then(() => claimNext(categoryId, moved));
    claiming = claimed;
    return claimed;
  },
  // 始めた引き取りが終わるまで待つ(なければすぐ)
  claimed(): Promise<unknown> {
    return claiming;
  },

  // 書きかけをメモに追加した。端末の書きかけは、メモを書くときに一緒に消える(shared/db/memos.ts の putMemo)
  added(draft: Draft): void {
    cancelRetry(draft.id);
    draft.renew();
  },

  // 書く欄が消えた。書きかけは残し、空なら片付ける。
  // 片付けた後に分かったこと(追加したばかりのメモの画像を、端末に保存できなかった)は、tell で伝える
  close(draft: Draft, tell: (message: string) => void): void {
    if (!draft.blank) return;
    own.get(draft)?.();
    own.delete(draft);
    draft.attachments.leaveScreen(tell);
  },
};
