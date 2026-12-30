// 監査の道具のテストで、アプリの代わりに、本物の Chromium で開く小さな画面とサーバ
import { createServer, type OutgoingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import type { BrowserContext } from "playwright";
import { newDevice, openTab, startBrowser, type Browser } from "../app/app.ts";

const PAGE = "<!doctype html><title>代わり</title><main></main>";

// 動き出すまでに、少しかかるもの
const SERVICE_WORKER = `addEventListener("install", (event) =>
  event.waitUntil(new Promise((resolve) => setTimeout(resolve, 300))));`;

type Received = { method: string; url: string; headers: Record<string, unknown>; body: string };

// 「/」は空の画面、「/sw.js」は Service Worker、ほかは answer の状態コード・ヘッダ・中身を返すサーバ。この2つのほかに届いたものを、順に覚える
export async function startSmallServer() {
  const received: Received[] = [];
  const answer: {
    status: number;
    headers: OutgoingHttpHeaders;
    body: string | Buffer;
    // その url に答えるまで、待つもの
    until?: (url: string) => Promise<void> | undefined;
  } = {
    status: 200,
    headers: {},
    body: "{}",
  };
  const server = createServer(async (request, response) => {
    const { method = "", url = "", headers } = request;
    if (url === "/")
      return response.setHeader("content-type", "text/html; charset=utf-8").end(PAGE);
    if (url === "/sw.js")
      return response.setHeader("content-type", "text/javascript").end(SERVICE_WORKER);
    let body = "";
    for await (const chunk of request) body += chunk;
    received.push({ method, url, headers, body });
    await answer.until?.(url);
    response.writeHead(answer.status, answer.headers).end(answer.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  const { port } = server.address() as AddressInfo;
  return { port, url: `http://localhost:${port}/`, received, answer, close: () => server.close() };
}

// prepare は、画面を開く端末を用意する
export async function openSmallPage(
  prepare: (browser: Browser) => Promise<BrowserContext> = newDevice,
) {
  const server = await startSmallServer();
  const browser = await startBrowser();
  const device = await prepare(browser);
  const tab = await openTab(device, server.url);
  return {
    server,
    browser,
    device,
    tab,
    show: (html: string) =>
      tab.evaluate((html) => void (document.querySelector("main")!.innerHTML = html), html),
    close: async () => {
      await browser.close();
      server.close();
    },
  };
}
