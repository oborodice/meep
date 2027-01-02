// ボタンと、その中の文字の置き場所([左, 上, 幅, 高さ])。待っている間の印を出しても、ずれないかを見るため
function box(rect: DOMRect): number[] {
  return [rect.left, rect.top, rect.width, rect.height];
}

export function placement(button: Element): { button: number[]; text: number[] | null } {
  const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent!.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    return {
      button: box(button.getBoundingClientRect()),
      text: box(range.getBoundingClientRect()),
    };
  }
  return { button: box(button.getBoundingClientRect()), text: null };
}

// 要素の中の、待っている間の回る印の全部。印は形を mask で切り抜いて描く(文字・アイコンは mask を使わない)ため、それで見分ける
export function spinners(element: Element): Element[] {
  const inside = [...element.querySelectorAll("*")];
  return inside.filter((each) => getComputedStyle(each).maskImage !== "none");
}

// 要素の中の、初めの回る印
export function spinner(element: Element): Element | null {
  return spinners(element)[0] ?? null;
}
