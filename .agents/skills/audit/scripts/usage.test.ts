import { beforeEach, expect, it } from "vitest";
import { countUsage } from "./usage.ts";

// 種類の名前も、本物の D1・R2 と同じにする。本物の D1 と同じく、this が自分でなければ動かない文と D1
class Statement {
  #values: unknown[] = [];
  readonly sql: string;
  constructor(sql: string) {
    this.sql = sql;
  }
  bind(...values: unknown[]) {
    const bound = new Statement(this.sql);
    bound.#values = values;
    return bound;
  }
  async all() {
    return { results: this.#values, meta: { rows_read: 3, rows_written: 1 } };
  }
  async run() {
    return { results: ["run"], meta: { rows_read: 3, rows_written: 1 } };
  }
  async raw() {
    return [this.#values];
  }
  async first() {
    return this.#values[0];
  }
}
class D1Database {
  #open = true;
  readonly name = "main";
  prepare(sql: string) {
    if (!this.#open) throw new Error("closed");
    return new Statement(sql);
  }
  async exec() {
    return this.#open;
  }
  // 包んだままの文が渡れば、#values を読めずに落ちる
  async batch(statements: Statement[]) {
    return Promise.all(statements.map((statement) => Statement.prototype.all.call(statement)));
  }
}

class R2Bucket {
  async list(options: { prefix: string }) {
    return { objects: [options.prefix] };
  }
}
let counted: ReturnType<typeof countUsage<{ MAIN: D1Database; FILES: R2Bucket; X: 1 }>>;
beforeEach(() => {
  counted = countUsage({ MAIN: new D1Database(), FILES: new R2Bucket(), X: 1 });
});

it("文を1つ動かすと、問い合わせと行を数え、本物の答えを返す", async () => {
  const { results } = await counted.env.MAIN.prepare("SELECT ?1").bind("a").all();
  expect(results).toEqual(["a"]);
  expect(counted.usage).toMatchObject({
    queries: 1,
    statements: 1,
    rowsRead: 3,
    rowsWritten: 1,
    uncounted: [],
  });
});

it("run と first も数える", async () => {
  const { MAIN: DB } = counted.env;
  expect((await DB.prepare("UPDATE a").run()).results).toEqual(["run"]);
  expect(await DB.prepare("SELECT ?1").bind("a").first()).toBe("a");
  expect(counted.usage).toMatchObject({ queries: 2, rowsRead: 6, uncounted: [] });
});

it("batch は1回の問い合わせに数え、文と行は全部を数える", async () => {
  const { MAIN: DB } = counted.env;
  const answers = await DB.batch([DB.prepare("UPDATE a").bind("b"), DB.prepare("UPDATE b")]);
  expect(answers.map(({ results }) => results)).toEqual([["b"], []]);
  expect(counted.usage).toMatchObject({ queries: 1, statements: 2, rowsRead: 6, rowsWritten: 2 });
});

it("行の数が付かない答えは、読むだけの文なら数え、書く文なら数えていないと知らせる", async () => {
  const { MAIN: DB } = counted.env;
  expect(await DB.prepare("\n  select 1").bind("a").raw()).toEqual([["a"]]);
  await DB.prepare("INSERT 1").raw();
  expect(counted.usage).toMatchObject({ queries: 2, rowsRead: 3, uncounted: ["INSERT 1"] });
});

it("R2 への操作を、名前ごとに数え、本物の答えを返す", async () => {
  await counted.env.FILES.list({ prefix: "a" });
  expect(await counted.env.FILES.list({ prefix: "b" })).toEqual({ objects: ["b"] });
  expect(counted.usage.r2).toEqual({ list: 2 });
});

it("数えない操作・操作でない項目・ほかの設定は、そのまま通す", async () => {
  expect(await counted.env.MAIN.exec()).toBe(true);
  expect(counted.env.MAIN.name).toBe("main");
  expect(counted.env.X).toBe(1);
});
