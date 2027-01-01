// Worker の一時的なテストで、Worker の処理が Cloudflare の上限をどれだけ使うかを数える。使い方は ../running-the-app.md。
// D1 と R2 を包み、頼まれたことは、そのまま本物に行わせる

export interface Usage {
  // D1 への問い合わせ。まとめて送る batch は、文がいくつでも1回
  queries: number;
  // まとめて送った文も、1つずつ数えたもの
  statements: number;
  rowsRead: number;
  rowsWritten: number;
  // 行の数が分からず、rowsRead・rowsWritten に入っていない文
  uncounted: string[];
  // R2 への操作の名前と回数
  r2: Record<string, number>;
}

type Method = (...args: unknown[]) => unknown;
type Methods = Record<string | symbol, unknown>;
// D1 の答えに付く、読んだ・書いた行の数
type Answer = { meta: { rows_read: number; rows_written: number } };
interface Database {
  prepare(sql: string): object;
  batch(statements: object[]): Promise<Answer[]>;
}

// 名前が replaced にあればそれを、なければ本物を返す。本物は、包んだものから呼ばれると動かないため、つなぎ直して渡す
function wrap(real: object, replaced: (name: string) => Method | undefined): object {
  return new Proxy(real, {
    get(_, name) {
      const value = (real as Methods)[name];
      if (typeof value !== "function") return value;
      return (typeof name === "string" && replaced(name)) || value.bind(real);
    },
  });
}

// D1 を、問い合わせのたびに usage に足すもので包む
function countD1(db: Database, usage: Usage): object {
  const addRows = ({ meta }: Answer) => {
    usage.rowsRead += meta.rows_read;
    usage.rowsWritten += meta.rows_written;
  };
  // 包んだ文から、本物の文を引く(本物の batch には、本物を渡す)
  const realOf = new WeakMap<object, object>();

  function wrapStatement(real: object, sql: string): object {
    const call = (name: string, ...args: unknown[]) =>
      ((real as Methods)[name] as Method).apply(real, args);
    const count = () => {
      usage.queries++;
      usage.statements++;
    };
    const withRows = (name: string) => async () => {
      count();
      const answer = (await call(name)) as Answer;
      addRows(answer);
      return answer;
    };
    // この2つの答えには、行の数が付かない。読むだけの文なら、数えるためにもう一度動かす
    const withoutRows =
      (name: string) =>
      async (...args: unknown[]) => {
        count();
        if (/^\s*select\b/i.test(sql)) addRows((await call("all")) as Answer);
        else usage.uncounted.push(sql);
        return call(name, ...args);
      };
    const replaced: Record<string, Method> = {
      bind: (...values) => wrapStatement(call("bind", ...values) as object, sql),
      all: withRows("all"),
      run: withRows("run"),
      raw: withoutRows("raw"),
      first: withoutRows("first"),
    };
    const statement = wrap(real, (name) => replaced[name]);
    realOf.set(statement, real);
    return statement;
  }

  const replaced: Record<string, Method> = {
    prepare: (sql) => wrapStatement(db.prepare(sql as string), sql as string),
    batch: async (statements) => {
      const real = (statements as object[]).map((statement) => realOf.get(statement)!);
      usage.queries++;
      usage.statements += real.length;
      const answers = await db.batch(real);
      for (const answer of answers) addRows(answer);
      return answers;
    },
  };
  return wrap(db, (name) => replaced[name]);
}

// R2 を、操作のたびに usage に足すもので包む
function countR2(bucket: Methods, usage: Usage): object {
  return wrap(bucket, (name) => (...args) => {
    usage.r2[name] = (usage.r2[name] ?? 0) + 1;
    return (bucket[name] as Method).apply(bucket, args);
  });
}

// env の D1 と R2(どんな名前のものも)を、数えるものに替えて返す。usage は、使うたびに増える。
// workerd の中での種類の名前で見分ける: ほかの Worker へのつなぎ等は、ない名前の関数も、あるように答える
export function countUsage<E extends object>(env: E): { env: E; usage: Usage } {
  const usage: Usage = {
    queries: 0,
    statements: 0,
    rowsRead: 0,
    rowsWritten: 0,
    uncounted: [],
    r2: {},
  };
  const counting = Object.entries(env).map(([name, binding]) => {
    const kind = binding?.constructor?.name;
    if (kind === "D1Database") return [name, countD1(binding as Database, usage)];
    return [name, kind === "R2Bucket" ? countR2(binding as Methods, usage) : binding];
  });
  return { env: Object.fromEntries(counting) as E, usage };
}
