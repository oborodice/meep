// 種から決まる、でたらめな選び方。同じ種なら、同じ順に選ぶ

// 0以上1未満の数を返す
export type Random = () => number;

// よく知られた作り方(線形合同法。MINSTD の改良版)の、割る数と掛ける数
const MODULUS = 2 ** 31 - 1;
const MULTIPLIER = 48_271;
// 隣り合う種が、似た数から始まらないように、離しておく(選んだ素数)
const SPREAD = 7919;

// seed は1以上の整数
export function randomFrom(seed: number): Random {
  let state = (seed * SPREAD + 1) % MODULUS;
  return () => (state = (state * MULTIPLIER) % MODULUS) / MODULUS;
}

export const pick = <T>(list: readonly T[], random: Random): T =>
  list[Math.floor(random() * list.length)];
