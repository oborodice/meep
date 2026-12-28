// ブラウザのテストで、画面の決まった所を、ブラウザの操作の窓口(CDP。chromium.ts)で押す・触れるための位置

export type Point = { x: number; y: number };

// 要素の真ん中(テストの画面の中の位置)
export function centerOf(element: Element): Point {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

// 窓口に渡す位置にする。窓口は画面全体の位置で押すため、テストの画面が入っている枠の位置を足す
export function inWindow({ x, y }: Point): Point {
  const frame = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
  return { x: frame.left + x, y: frame.top + y };
}
