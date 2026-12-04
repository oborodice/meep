import * as api from './api'

// ログインが要るかどうか。サーバーが 401 を返したら立て(sync.ts)、ログインし直したら下ろす
let loginRequired = $state(false)

// invalid は合言葉の誤り、locked は失敗が続いてしばらく受け付けない状態(minutes はあと何分か)、
// failed はそれ以外(通信の失敗・サーバーの不調等)
export type LoginResult =
  | { kind: 'ok' }
  | { kind: 'invalid' }
  | { kind: 'locked'; minutes: number }
  | { kind: 'failed' }

export const session = {
  get loginRequired(): boolean {
    return loginRequired
  },

  requireLogin(): void {
    loginRequired = true
  },

  // 合言葉でログインする
  async login(passphrase: string): Promise<LoginResult> {
    try {
      const response = await api.login(passphrase)
      if (response.ok) {
        loginRequired = false
        return { kind: 'ok' }
      }
      if (response.status === 401) return { kind: 'invalid' }
      if (response.status === 429) {
        // サーバーが返す残りの秒数(Retry-After)を、分に切り上げる
        const seconds = Number(response.headers.get('retry-after'))
        return { kind: 'locked', minutes: Math.max(1, Math.ceil(seconds / 60)) }
      }
      return { kind: 'failed' }
    } catch (error) {
      console.error(error)
      return { kind: 'failed' }
    }
  },
}
