import { mount } from "svelte";
import "./app.css";
import { storageUsable } from "./lib/storage/storage-usable";
import StorageUnusable from "./lib/storage/StorageUnusable.svelte";

// 端末に保存できるときだけ、アプリを読み込む。アプリには、読み込んだだけで保存場所を読む所がいくつもあり、
// 使えないと投げて画面が真っ白になるため(1つずつ守るより、入口で分けるほうが漏れがない)。
// 取りに行くのは、ビルドした画面では、確かめる前に始めている(vite/preload-app.ts)
const target = document.getElementById("app")!;
if (storageUsable()) (await import("./start")).start(target);
else mount(StorageUnusable, { target });
