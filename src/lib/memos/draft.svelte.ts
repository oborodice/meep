import type { AttachedImage, StoredDraft } from "#shared/db";
import { isEmptyMemo } from "#shared/memo";
import { Attachments } from "../images/attach/attachments.svelte";

// 書く欄の書きかけ1つ(本文と、付けた画像)。端末への保存と、どれをどの画面に出すかは drafts.svelte.ts
export class Draft {
  // 追加したときに、メモの ID になる(shared/db/memos.ts の putMemo)
  #id = $state<string>(crypto.randomUUID());
  body = $state("");
  readonly attachments = new Attachments();
  // 書いた画面のカテゴリ(null なら全てのメモ)
  categoryId: string | null;
  // 最後に変えた時刻
  updatedAt = 0;

  constructor(categoryId: string | null) {
    this.categoryId = categoryId;
  }

  get id(): string {
    return this.#id;
  }

  // 端末に残すものがないか(縮めている途中の画像は、縮め終えてから残す)
  get empty(): boolean {
    return isEmptyMemo(this.body, this.attachments.items.length);
  }

  // 捨ててよいか(添付している途中の画像も、書きかけのうち)
  get blank(): boolean {
    return this.empty && !this.attachments.attaching;
  }

  // 端末に残しておいた書きかけを続ける
  restore(
    stored: Pick<StoredDraft, "id" | "body" | "updatedAt">,
    images: readonly AttachedImage[],
  ): void {
    this.#id = stored.id;
    this.body = stored.body;
    this.updatedAt = stored.updatedAt;
    this.attachments.restore(images);
  }

  // 空にして、次のメモの書きかけにする(追加した後)。Attachments は替えない(追加したメモの画像を保存できなかったと、後から伝えるため)
  renew(): void {
    this.#id = crypto.randomUUID();
    this.body = "";
    this.attachments.clear();
  }
}
