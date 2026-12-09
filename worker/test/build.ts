// サーバーの結合テストで、今の版の画面から送ったことにするヘッダー(画面用の API は、版の印がないと 409 で断る)
import { BUILD_HEADER, BUILD_ID } from "#shared/build";

export const currentBuild = { [BUILD_HEADER]: BUILD_ID };
