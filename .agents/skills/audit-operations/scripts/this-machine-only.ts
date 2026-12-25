// rehearse.ts が動かす本物の cf に、node --require で先に読み込ませる(--import では、中で動くスレッドの一部に届かない)。
// このコンピュータの外につなごうとしたら、つなぐ前(名前を引く前)に、そのプロセスを止める。
// 止めるのは、Node.js の TCP の接続だけ。UDP、DNS だけの問い合わせ、Node.js でないプログラム、環境変数を渡されなかった
// Node.js、localhost を自分で別の番地に読み替える接続は止めない
import { writeSync } from "node:fs";
import { Socket, type TcpNetConnectOpts } from "node:net";

const isThisMachine = (host: string) =>
  host === "localhost" || host === "::1" || /^127(\.\d+){3}$/.test(host);

// fetch・https・WebSocket も、どれもこの connect を通る
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (this: Socket, ...args: unknown[]) {
  // net.connect から来るときは、引数が1つの配列にまとまっている
  const [first, second] = (Array.isArray(args[0]) ? args[0] : args) as unknown[];
  // ポートとホストを並べて渡す形と、まとめて渡す形がある。ホストがなければ、localhost か、このコンピュータの中のソケット
  const host =
    typeof first === "object" ? (first as Partial<TcpNetConnectOpts>).host : (second as unknown);
  if (typeof host === "string" && !isThisMachine(host)) {
    writeSync(2, `Stopped: this would connect to ${host}, which isn't on this machine\n`);
    // exit では、スレッドの中だとそのスレッドしか終わらない
    process.kill(process.pid, "SIGKILL");
  }
  return Reflect.apply(connect, this, args) as Socket;
};
