// サーバにあるものを、外部用の API で読む。画面を開くスクリプトの中で使う(../trying-out.md)
import type { Page } from "playwright";

// 監査の道具が、手元のサーバに渡す鍵
const API_TOKEN = "local";

// path は /api/v1/ より後(memos?category=<ID> 等)
export async function readApi(tab: Page, path = "memos"): Promise<unknown> {
  const response = await tab.request.get(`${new URL(tab.url()).origin}/api/v1/${path}`, {
    headers: { authorization: `Bearer ${API_TOKEN}` },
  });
  if (!response.ok()) throw new Error(`${response.status()} ${await response.text()}`);
  return response.json();
}
