// ブラウザのテストで、アイコン(svg)が上下逆さに出ているか。
// 回すクラス・スタイルをどの要素に付けても測れるよう、画面に出るまでの変形を全部合わせた向きで見る
export function isUpsideDown(svg: SVGSVGElement): boolean {
  return svg.getScreenCTM()!.d < 0;
}
