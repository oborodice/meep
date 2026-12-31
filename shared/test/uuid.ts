// 端末で作る ID と、変更の印(token)の形(crypto.randomUUID が返すもの)。サーバは、UUID でないものを受け付けない(worker/ の z.uuid())
export const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
