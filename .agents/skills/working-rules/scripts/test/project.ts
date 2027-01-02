// 試すためのプロジェクトを、一時的なフォルダに作る
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { onTestFinished, vi } from "vitest";

// files(一番上からの道のりと、中身)を持つプロジェクトで動かしたことにし、その場所を返す
export function startIn(files: Record<string, string>): string {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "project-")));
  onTestFinished(() => rmSync(top, { recursive: true, force: true }));
  for (const [path, text] of Object.entries({ ".git": "", ...files })) {
    mkdirSync(join(top, dirname(path)), { recursive: true });
    writeFileSync(join(top, path), text);
  }
  vi.spyOn(process, "cwd").mockReturnValue(top);
  return top;
}
