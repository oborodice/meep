// アプリの名前。設定(app.config.ts に app.config.local.ts を重ねたもの)から、vite.config.ts の define で埋め込む
declare const __APP_NAME__: string;
export const APP_NAME: string = __APP_NAME__;
