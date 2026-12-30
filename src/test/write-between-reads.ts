import { onTestFinished, vi } from "vitest";

type Db = typeof import("#shared/db");

// 端末の行を全部読む関数(name)が呼ばれたら、その直後に、ほかのタブの書き込み(write)を1度始めさせる。
// 続けて始めた読み込みは、間で待たなくても(Promise.all)、この書き込みの後の中身を読む(IndexedDB は、始めた順に進めるため)。
// 読み込みが始まってから書くと(when-reading-all.ts)、一緒に始めた読み込みが先に進んでしまい、間に入れない。
// #shared/db を使うファイルを読み込む前に呼ぶ。返す関数で、書き終えるのを待つ
export function writeBetweenReads(
  name: "getAllMemos" | "getAllCategories",
  write: (db: Db) => Promise<unknown>,
): () => Promise<unknown> {
  let writing: Promise<unknown> | undefined;
  vi.doMock("#shared/db", async (importActual) => {
    const actual = await importActual<Db>();
    const readAll = () => {
      const reading = actual[name]();
      writing ??= write(actual);
      return reading;
    };
    return { ...actual, [name]: readAll };
  });
  onTestFinished(() => void vi.doUnmock("#shared/db"));
  return () => {
    if (!writing) throw new Error(`${name} was not called`);
    return writing;
  };
}
