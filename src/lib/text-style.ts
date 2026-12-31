// 文字の間・行の高さ・字の大きさが、後から変わったときに知らせる(読みやすくするための、利用者のスタイルや拡張機能。
// 文字の間を広げるブックマークレット等)。中身に合わせて測った高さ・切れているかは、変わっても大きさの変化が起きず、
// 測り直されないまま中身が隠れるため。
// 文字を入れた見えない見本を1つ置き、その大きさの変化で気付く。知らせるのは次の描画の前にする
// (知らせを受けた側が、その場で大きさを変えると、ResizeObserver が同じ描画の中で知らせきれず、警告を出すため)

const listeners = new Set<() => void>();
let probe: HTMLElement | undefined;
let observer: ResizeObserver | undefined;

function sizeOf(element: Element): string {
  const { width, height } = element.getBoundingClientRect();
  return `${width}x${height}`;
}

// 見本を置き直すとき(ほかが取り除いた)は、前の見張りをやめてから置く
function watch(): void {
  observer?.disconnect();
  const sample = document.createElement("span");
  probe = sample;
  // 漢字・かな、英字、空白を入れる(文字の間・単語の間の、どちらが広がっても幅が変わるように)
  sample.textContent = "あ a";
  sample.ariaHidden = "true";
  Object.assign(sample.style, {
    position: "fixed",
    top: "0",
    left: "0",
    visibility: "hidden",
    pointerEvents: "none",
    whiteSpace: "nowrap",
  });
  document.body.append(sample);
  // 置いたときの大きさをすぐ測っておく(見張り始めの最初の知らせは、変わっていなければ知らせない。
  // 最初の知らせを待ってから測ると、その前に変わった分を見落とすため)
  let size = sizeOf(sample);
  let frame = 0;
  observer = new ResizeObserver(() => {
    const next = sizeOf(sample);
    if (next === size) return;
    size = next;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => listeners.forEach((listener) => listener()));
  });
  observer.observe(sample);
}

// 変わったときに listener を呼ぶ。返す関数でやめる
export function onTextStyleChange(listener: () => void): () => void {
  if (!probe?.isConnected) watch();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
