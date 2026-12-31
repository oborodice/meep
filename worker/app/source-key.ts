// サインインの総当たり対策で、失敗を数える送り元の単位(sign_in_attempts の key)

// 全体で数える行の key(送り元の key とは重ならない)
export const ALL_SOURCES = "*";

// 送り元の IP アドレス(Cloudflare が付ける CF-Connecting-IP)から、数える単位を作る。
// IPv4 はそのまま。IPv6 は先頭の64ビットにする(1つの回線に、ふつう64ビット分のアドレスが割り当てられ、変えて試せるため)。
// 付いていなければ(手元で動かしているとき)、1つの送り元とする
export function sourceKey(ip: string | undefined): string {
  if (!ip) return "unknown";
  if (!ip.includes(":")) return ip;
  // IPv6 の形で書いた IPv4 のアドレスは、IPv4 にそろえる(先頭の64ビットは、どれも同じになるため)
  const mapped = /(?<=^::ffff:)\d+\.\d+\.\d+\.\d+$/i.exec(ip);
  if (mapped) return mapped[0];
  const [head = "", tail] = ip.toLowerCase().split("::");
  const groups = (part: string | undefined): string[] =>
    part ? part.split(":").flatMap((group) => (group.includes(".") ? ["0", "0"] : [group])) : [];
  const left = groups(head);
  const right = groups(tail);
  const full = [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return `${full
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}
