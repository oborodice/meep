// issue と PR に1つ付けるラベル。どれを選ぶかは .agents/skills/working-rules/records.md、リリースノートでの分け方は .github/release.yml
export const LABELS = ["bug", "documentation", "enhancement"] as const;
export type Label = (typeof LABELS)[number];

export const isLabel = (name: string | undefined): name is Label =>
  LABELS.some((label) => label === name);
