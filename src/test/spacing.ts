// app.css の大きさ(--spacing-<name>)の、今の画面での値(px)。画面の幅で変わるものもあるため、測るテストが、数を書き写さずに比べる
export function spacing(name: "card" | "touch"): number {
  const probe = document.createElement("div");
  probe.style.width = `var(--spacing-${name})`;
  document.body.append(probe);
  const size = probe.getBoundingClientRect().width;
  probe.remove();
  return size;
}
