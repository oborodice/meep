// ファイルを渡すための道具(選ぶ・貼り付ける・落とす)と、渡す画像を描く道具。使い方は ../running-the-app.md
import type { Locator, Page } from "playwright";

type Image = { name: string; mimeType: string; buffer: Buffer };
// 手元のファイルのパスか、drawImage で描いた画像
type Files = string[] | Image[];

// ファイルを、新しいメモの欄(form)かカードに、選んで付ける
export const attach = (place: Locator, files: Files) =>
  place.locator("input[type=file]").setInputFiles(files);

// ファイル(と文字)を持った知らせを、target に順に送る。ファイルは、画面に出さない欄で選び、本物の File にする
async function send(
  target: Locator,
  types: ("paste" | "dragenter" | "dragover" | "drop")[],
  files: Files,
  text: string,
): Promise<void> {
  const input = await target.page().evaluateHandle(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    return input;
  });
  await input.setInputFiles(files);
  await target.evaluate(
    (element, { input, types, text }) => {
      const data = new DataTransfer();
      for (const file of input.files!) data.items.add(file);
      if (text) data.setData("text/plain", text);
      for (const type of types) {
        const init = { bubbles: true, cancelable: true };
        element.dispatchEvent(
          type === "paste"
            ? new ClipboardEvent(type, { ...init, clipboardData: data })
            : new DragEvent(type, { ...init, dataTransfer: data }),
        );
      }
    },
    { input, types, text },
  );
  await input.dispose();
}

// 欄に貼り付ける。text は、一緒にコピーした文字。アプリが受け取らなかったものを、ブラウザが貼ることはない
export const paste = (field: Locator, files: Files, text = "") =>
  send(field, ["paste"], files, text);

// 持って来て、欄の上に落とす。知らせは、欄を囲む form やカードにも届く
export const drop = (field: Locator, files: Files, text = "") =>
  send(field, ["dragenter", "dragover", "drop"], files, text);

// 選んだ大きさの、1色の画像
export async function drawImage(
  tab: Page,
  width: number,
  height: number,
  { color = "teal", type = "png" }: { color?: string; type?: "png" | "jpeg" | "webp" } = {},
): Promise<Image> {
  const mimeType = `image/${type}`;
  const url = await tab.evaluate(
    ([width, height, color, type]) => {
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const context = canvas.getContext("2d")!;
      context.fillStyle = color;
      context.fillRect(0, 0, width, height);
      return canvas.toDataURL(type);
    },
    [width, height, color, mimeType] as const,
  );
  const buffer = Buffer.from(url.split(",")[1], "base64");
  return { name: `${width}x${height}.${type}`, mimeType, buffer };
}
