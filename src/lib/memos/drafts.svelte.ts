import {
  deleteDraft,
  getDrafts,
  putDraft,
  takeOverDraft,
  type AttachedImage,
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

function store(draft: Draft): void {
  const { id } = draft;
  if (draft.empty && !stored.has(id)) return;
  stored.add(id);
  draft.updatedAt = Date.now();
  writeWithRetry(id, () => (draft.empty ? deleteDraft(id) : storeWhatFits(draft)));
}

// 書きかけを、まだ残していない画像と一緒に書く。書けなければ(容量の不足等)、本文を先に書いてから、画像を1枚ずつ書き、
// 書けなかった画像を伝える(画像のせいで、本文まで失わないように)。その画像は書く欄に出したままにし、次の保存と書き直しで、また試す。
// 前に書けなかった画像があれば、初めから分けて書く(打つたびに、本文が、書けない画像を待たないように)。
// 全て書けたかで解決する
async function storeWhatFits(draft: Draft): Promise<boolean> {
  const { attachments, updatedAt } = draft;
  const added = attachments.images.filter((image) => !storedImages.has(image.id));
  if (added.length === 0) return write(draft, []);
  const tried = new Set<string>();
  if (attachments.saveFailed || !(await write(draft, added))) {
    // 待つ間に、追加した・空にしたなら、残るものがなく、何も書かれない(putDraft)
    if (!(await write(draft, []))) return false;
    // まだ試していない画像から試す(打ち続けて、残りを次の保存に任せ続けても、入る画像が、入らない画像の後ろで待ち続けないように)
    const failed = new Set(attachments.items.filter((item) => item.saveFailed).map(({ id }) => id));
    for (const image of added.toSorted((a, b) => +failed.has(a.id) - +failed.has(b.id))) {
      // 待つ間に外した・追加したメモのものになった画像は書かない(誰も片付けないため)
      if (!attachments.items.some((item) => item.id === image.id)) continue;
      await write(draft, [image]);
      tried.add(image.id);
      // 次の保存が始まったら、残りは任せる(遅い端末で何枚も入らないと、打つたびに重なり、次の本文が何秒も遅れるため)
      if (draft.updatedAt !== updatedAt) break;
    }
  }
  // 試し終えてから、まとめて伝える(1枚ずつ伝えると、そのたびに読み上げ、下のボタンも動くため)。
  // 重なったほかの保存が残した画像は、これが書けなくても、保存できている
  for (const { id } of added) {
    const isStored = storedImages.has(id);
    if (isStored || tried.has(id)) attachments.setSaveFailed(id, !isStored);
  }
  return added.every(({ id }) => storedImages.has(id));
}

// 書きかけの今の中身を、まだ残していない画像のうち added だけを付けて書く
async function write(draft: Draft, added: readonly AttachedImage[]): Promise<boolean> {
  const written = await putDraft(
    {
      id: draft.id,
      owner,
      categoryId: draft.categoryId,
      body: draft.body,
      images: draft.attachments.images.map(({ id, width, height, type }) => ({
        id,
        width,
        height,
        type,
      })),
      updatedAt: draft.updatedAt,
    },
    added,
  );
  if (written) for (const { id } of added) storedImages.add(id);
  return written;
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
