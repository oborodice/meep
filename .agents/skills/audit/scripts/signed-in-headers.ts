// 画面を通さずに画面用の API を呼ぶスクリプトのための、サインインした端末のヘッダ
import { BUILD_HEADER, PASSPHRASE } from "./app.ts";
import { BUILD } from "./prepare.ts";

const PREPARE = "node .claude/skills/audit/scripts/prepare.ts";

// 断られた理由。ありそうな原因が分かる番号には、それと、どうすればよいかを添える
function refusal(response: Response): string {
  const causes: Record<number, string> = {
    401:
      "A .dev.vars in this checkout probably sets another passphrase, which wins over " +
      "the one the audit scripts use: run this in a worktree without that file",
    409: `The build in this checkout isn't named ${BUILD}: run ${PREPARE}`,
    429:
      "Too many wrong passphrases were tried on this checkout's local data. " +
      "If it has a .dev.vars, run this in a worktree without that file. " +
      `Otherwise wait ${response.headers.get("retry-after")} seconds, or, if nobody needs that data, ` +
      `stop every server on it and delete it for good with ${PREPARE} --empty`,
  };
  const cause = causes[response.status];
  return `Not signed in: ${response.status}${cause ? `. ${cause}` : ""}`;
}

// startServer が出したサーバにサインインし、以後のリクエストに付けるヘッダ(版の名前と Cookie)を返す
export async function signedInHeaders(url: string): Promise<Record<string, string>> {
  const buildHeader = { [BUILD_HEADER]: BUILD };
  const response = await fetch(`${url}/api/app/auth/sign-in`, {
    method: "POST",
    body: JSON.stringify({ passphrase: PASSPHRASE }),
    headers: { ...buildHeader, "content-type": "application/json" },
  });
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error(refusal(response));
  return { ...buildHeader, cookie };
}
