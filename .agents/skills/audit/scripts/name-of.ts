declare global {
  interface Window {
    nameOf: (element: Element) => string;
  }
}

// 監査の道具が出す、要素の呼び名を答える nameOf を、画面に足す。画面の中で動く(外の値は使えない)
export function addNameOf(): void {
  // 名札の文字。中にある欄の、自分の文字(選ぶ欄の項目等)は入れない
  const textBeside = (label: Element, field: Element) => {
    const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
    let text = "";
    while (walker.nextNode())
      if (!field.contains(walker.currentNode)) text += walker.currentNode.textContent;
    return text.trim();
  };
  window.nameOf = (element) => {
    // labels があるのは、欄とボタンだけ
    const label = (element as Partial<HTMLInputElement>).labels?.[0];
    const named = (label && textBeside(label, element)) || element.textContent;
    const text = element.ariaLabel ?? named.trim().replace(/\s+/g, " ");
    if (text) return `<${element.localName}> ${text.slice(0, 30)}`;
    // 名前のない欄どうしを、見分けられるように
    const marks = ["id", "name", "type", "placeholder"]
      .filter((name) => element.hasAttribute(name))
      .map((name) => ` ${name}="${element.getAttribute(name)}"`);
    return `<${element.localName}${marks.join("")}>`;
  };
}
