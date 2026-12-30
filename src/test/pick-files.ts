import { dataTransfer } from "./data-transfer";

// ファイルを選ぶ画面で、選び終えた。画面を開いている間にページから外れた欄にも使える(userEvent.upload は、ページにある欄だけ)
export function pickFiles(input: HTMLInputElement, files: File[]): void {
  input.files = dataTransfer(files).files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
