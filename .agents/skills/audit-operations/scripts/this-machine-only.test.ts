import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { type AddressInfo, createServer, type Socket } from "node:net";
import { expect, it, onTestFinished, vi } from "vitest";
import { CF_ENV } from "./stand-in.ts";

// cf に渡すのと同じ環境変数で、Node.js に短いコードを動かさせる
const run = (code: string) =>
  spawnSync(process.execPath, ["-e", code], {
    env: { ...process.env, ...CF_ENV },
    encoding: "utf8",
  });

const stopped = (host: string) =>
  `Stopped: this would connect to ${host}, which isn't on this machine\n`;

// 決して使われない名前と番地。止め損ねても、どこにも届かない
it.each([
  ["fetch", "fetch('https://api.invalid/').catch(() => {})", "api.invalid"],
  ["fetch(番地で)", "fetch('http://192.0.2.1/').catch(() => {})", "192.0.2.1"],
  ["https", "require('https').get('https://api.invalid/').on('error', () => {})", "api.invalid"],
  [
    "ポートとホストを並べた connect",
    "new (require('net').Socket)().connect(443, 'api.invalid').on('error', () => {})",
    "api.invalid",
  ],
  [
    "このコンピュータの名前で始まる、よそのホスト",
    "fetch('http://127.0.0.1.invalid/').catch(() => {})",
    "127.0.0.1.invalid",
  ],
  [
    "スレッドの中",
    "new (require('worker_threads').Worker)(`fetch('https://api.invalid/').catch(() => {})`, { eval: true })",
    "api.invalid",
  ],
])("%s で外につなごうとしたら、行き先を出してプロセスごと止める", (_, code, host) => {
  const { signal, stdout, stderr } = run(`${code}; setTimeout(() => console.log("went on"), 5000)`);
  expect(signal).toBe("SIGKILL");
  expect(stderr).toBe(stopped(host));
  expect(stdout).toBe("");
});

it("動かした先の Node.js も止める", () => {
  const code = `const { signal } = require("child_process").spawnSync(process.execPath, ["-e", "fetch('https://api.invalid/').catch(() => {})"]); console.log(signal)`;
  expect(run(code).stdout).toBe("SIGKILL\n");
});

it.each(["HTTP_PROXY", "http_proxy", "HTTPS_PROXY", "https_proxy"])(
  "このコンピュータのプロキシ(%s)があっても、そこを通って外に出ない",
  async (name) => {
    const onConnection = vi.fn((socket: Socket) => void socket.destroy());
    const proxy = createServer(onConnection).listen(0, "127.0.0.1");
    onTestFinished(() => void proxy.close());
    await once(proxy, "listening");
    const { port } = proxy.address() as AddressInfo;
    // NODE_USE_ENV_PROXY は、fetch にプロキシの環境変数を読ませる
    const asked = { NODE_USE_ENV_PROXY: "1", [name]: `http://127.0.0.1:${port}` };
    const code = `fetch('https://api.invalid/').catch(() => {})`;
    const child = spawn(process.execPath, ["-e", code], {
      env: { ...process.env, ...asked, ...CF_ENV },
      stdio: "ignore",
    });
    expect(await once(child, "exit")).toEqual([null, "SIGKILL"]);
    expect(onConnection).not.toHaveBeenCalled();
    // fetch は小文字の方を先に読む。大文字の方だけを読むものにも、渡らないこと
    expect(run(`console.log(process.env.${name} === "")`).stdout).toBe("true\n");
  },
);

it.each(["127.0.0.1", "localhost"])("このコンピュータ(%s)には、つなげる", (host) => {
  const code = `const server = require("http").createServer((_, response) => response.end("answer"));
    server.listen(0, "${host}", async () => {
      const response = await fetch("http://${host}:" + server.address().port);
      console.log(await response.text());
      server.close();
    });`;
  expect(run(code).stdout).toBe("answer\n");
});

// 相手がいるとは限らないため、つなごうとしたことだけを見る
it.each([
  ["IPv6 の番地", "1, '::1'"],
  ["ホストなし", "1"],
  ["コンピュータの中のソケット", "'/no-such.sock'"],
])("このコンピュータを%sで指しても、止めない", (_, target) => {
  const tried = `() => { console.log("tried"); process.exit() }`;
  const code = `require("net").connect(${target}).on("error", ${tried}).on("connect", ${tried})`;
  expect(run(code).stdout).toBe("tried\n");
});
