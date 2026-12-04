import * as api from './api'

// ログインが要るかどうか。サーバーが 401 を返したら立て(sync.ts)、ログインし直したら下ろす
let loginRequired = $state(false)

export type LoginResult = 'ok' | 'invalid' | 'failed'

export const session = {
  get loginRequired(): boolean {
    return loginRequired
  },

  requireLogin(): void {
    loginRequired = true
  },

  // 合言葉でログインする。invalid は合言葉の誤り、failed はそれ以外(通信の失敗・サーバーの不調等)
  async login(passphrase: string): Promise<LoginResult> {
    try {
      const response = await api.login(passphrase)
      if (response.ok) {
        loginRequired = false
        return 'ok'
      }
      return response.status === 401 ? 'invalid' : 'failed'
    } catch (error) {
      console.error(error)
      return 'failed'
    }
  },
}
