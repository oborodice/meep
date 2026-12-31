// 端末で作る ID の形(crypto.randomUUID が返すもの)。サーバは、UUID でない ID を受け付けない(worker/validate.ts)
export const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
