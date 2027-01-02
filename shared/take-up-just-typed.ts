import { getUnsaved, takeUpUnsaved, type Unsaved } from "./db";
import { MINUTE_MS } from "./time";

// これより前に打った文字は、受け取った後に重ねる(takeUpJustTyped)。読み込み直した・落ちてすぐ開き直したときは、
// 待たずに出したい。その間にほかの端末で同じものを直すことは、ほとんどないとみなして選んだ値
export const JUST_TYPED_MS = MINUTE_MS;

// 画面を開いたとき・画面がなくなったとき(Service Worker。sw/send-left.ts)に、保存し終えずに残った文字を、端末の行に重ねる。
// 返すのは、行が変わったものの ID。両方が同時に呼んでも、重ねるのは片方だけ(takeUpUnsaved が、読むのと消すのを1つのトランザクションで行う)。
// 古いものは、残しておく(サーバから受け取った後に、sync.ts が重ねる)。閉じてから開くまでに、ほかの端末で直していると、
// 重ねて送ったときに、新しい文字を戻してしまうため(受け取った文字が違えば、残した文字は消える)。
// 受け取り終えるまでの間に、同じものを打ち始めると、残した文字は消える(打った方が新しいため)。
// ほかのタブがカードを使っているメモ(card-locks.ts)も重ねる。読み込み直した前の画面のロックが、まだ外れていないことがあり、
// 見分けられないため(使っている途中のものなら、打ちかけの本文を1度余分に送るだけで、失うものはない)。
// オフラインなら、受け取るのを待てないため、全て重ねる(オフラインで直したときと同じく、後から送った方が勝つ)
// except は、重ねずに残すものの ID
export async function takeUpJustTyped(
  store: Unsaved["store"],
  except?: ReadonlySet<string>,
): Promise<string[]> {
  if (!navigator.onLine) return takeUpUnsaved(store, { except });
  const now = Date.now();
  // 時計が進んでいた間に打った文字は、いつのものか分からないため、古いものと同じく残しておく。
  // 少し先なだけなら、時計が少し戻っただけと見て、打ったばかりのものとして重ねる
  const ahead = (await getUnsaved())
    .filter(({ updatedAt }) => updatedAt >= now + JUST_TYPED_MS)
    .map(({ id }) => id);
  return takeUpUnsaved(store, {
    typedAfter: now - JUST_TYPED_MS,
    except: new Set([...(except ?? []), ...ahead]),
  });
}
