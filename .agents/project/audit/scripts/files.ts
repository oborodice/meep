// ファイルを渡すための道具と、渡す画像を描く道具
// 同じ役目のものが、スキル(audit)の側にもある(中身は、それぞれが使う分だけ): どちらも、相手なしで動くように
import type { Locator, Page } from "playwright";

type Image = { name: string; mimeType: string; buffer: Buffer };
// 手元のファイルのパスか、drawImage で描いた画像
type Files = string[] | Image[];

// ファイルを、新しいメモの欄(form)かカードに、選んで付ける
export const attach = (place: Locator, files: Files) =>
  place.locator("input[type=file]").setInputFiles(files);

// canvas が文字にして返した絵(data: の URL)の中身
const contentsOf = (url: string) => Buffer.from(url.split(",")[1], "base64");

// 選んだ大きさの、1色の画像
export async function drawImage(
  tab: Page,
  width: number,
  height: number,
  { color = "teal", type = "png" }: { color?: string; type?: "png" | "webp" } = {},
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
  return { name: `${width}x${height}.${type}`, mimeType, buffer: contentsOf(url) };
}
