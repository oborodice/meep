// ファイルを文字として読む import(Vite の ?raw)の型。vite/client を使わないのは、Worker のコードで import.meta.env や CSS の import まで通ってしまうため
declare module "*?raw" {
  const text: string;
  export default text;
}
