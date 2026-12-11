import { APP_NAME } from "#shared/app";

// 画面が古い(サーバーが 409 を返した。shared/build.ts)ときに、利用者に伝える文。同期の行とログイン画面で使う
export const OUTDATED_MESSAGE = `新しいバージョンがあります。${APP_NAME} を全て閉じて、開き直してください。`;
