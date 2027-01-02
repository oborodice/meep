// 画像の一覧に、ほかで変えた画像だけを反映する決まりの例。端末(shared/image.ts の mergeImages)と、
// サーバ(worker/app/memos.ts の SQL)が同じ結果になるように、両方のテストで使う。
// 画像は1文字の名前で書く。held: 反映する先の一覧、latest: 変えた側の今の一覧、ids: 変えた画像
export const MERGES: {
  name: string;
  held: string;
  latest: string;
  ids: string;
  merged: string;
}[] = [
  {
    name: "どちらも付けたら、両方を残す(先にあった分の後ろに、付けた順に足す)",
    held: "abx",
    latest: "abyz",
    ids: "yz",
    merged: "abxyz",
  },
  {
    name: "片方が外し、もう片方が付けたら、外した画像だけがなくなる",
    held: "abx",
    latest: "b",
    ids: "a",
    merged: "bx",
  },
  {
    name: "もう外された画像は、変えた側の一覧に残っていても戻さない",
    held: "b",
    latest: "aby",
    ids: "y",
    merged: "by",
  },
  {
    name: "もう反映した変更を重ねても、増えず、並びも変わらない",
    held: "axyb",
    latest: "ax",
    ids: "x",
    merged: "axyb",
  },
  {
    name: "同じ画像をどちらも外した・付けて送る前に外したなら、どこにも付かない",
    held: "a",
    latest: "a",
    ids: "x",
    merged: "a",
  },
  { name: "全部外したら、空になる", held: "ab", latest: "", ids: "ab", merged: "" },
  { name: "画像を変えていなければ、そのまま", held: "ab", latest: "x", ids: "", merged: "ab" },
];
