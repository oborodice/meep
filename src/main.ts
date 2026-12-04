import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { memos } from './lib/memos.svelte'
import { startSync } from './lib/sync'

const app = mount(App, {
  target: document.getElementById('app')!,
})

// 画面は先に出し、保存済みのメモは読み込めたら一覧に足す(開いたらすぐ書けるようにするため)
void memos.load().catch(console.error)

startSync()

export default app
