import { expect, it, vi } from "vitest";
import defaults from "../app.config.ts";

vi.mock("../vite/app-config.ts", () => ({
  loadAppConfig: async () => ({ ...defaults, resourceName: "meep-work" }),
}));

it("Worker・D1・R2 の名前は、設定の resourceName から作る(同じアカウントに2つ置けるように)", async () => {
  const { default: config } = await import("../cloudflare.config.ts");
  const { worker } = await config({ mode: "production", isPreview: false });
  expect(worker.name).toBe("meep-work");
  expect(worker.env.DB.name).toBe("meep-work");
  expect(worker.env.IMAGES.name).toBe("meep-work-images");
});
