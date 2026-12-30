// 知らせる先の一覧。shared/db/ は画面も通信も知らないため、知らせを受ける側に、外から登録してもらう
export function listeners<A extends unknown[] = []>() {
  const list: ((...args: A) => void)[] = [];
  return {
    add: (listener: (...args: A) => void): void => void list.push(listener),
    // 1つが投げても、ほかの知らせる先と、知らせた側の続き(書き込みの結果を返す等)を止めないように
    notify: (...args: A): void =>
      list.forEach((listener) => {
        try {
          listener(...args);
        } catch (error) {
          console.error(error);
        }
      }),
  };
}
