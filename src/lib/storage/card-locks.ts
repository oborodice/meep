import { heldIds, holdShared } from "./shared-locks";

// 使っているカードのメモごとに持つロック(名前の後ろに ID を付ける)
const CARD_LOCK = "meep-card:";

// カードを使っている間、持つ。返す関数で外す
export const holdCard = (id: string): (() => void) => holdShared(CARD_LOCK + id);

// 全てのタブで、使っているカードのメモの ID
export const cardsInUse = (): Promise<ReadonlySet<string>> => heldIds(CARD_LOCK);
