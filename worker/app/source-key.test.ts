import { describe, expect, it } from "vitest";
import { ALL_SOURCES, sourceKey } from "./source-key";

describe("sourceKey", () => {
  it("IPv4 は、アドレスそのものにする", () => {
    expect(sourceKey("203.0.113.9")).toBe("203.0.113.9");
  });

  it("IPv6 は、先頭の64ビットにする(同じ回線の中でアドレスを変えても、同じ送り元になる)", () => {
    expect(sourceKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(sourceKey("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
  });

  it("IPv6 の書き方の違い(省いた0・先頭の0・大文字)は、同じ送り元になる", () => {
    expect(sourceKey("2001:DB8::1")).toBe("2001:db8:0:0::/64");
    expect(sourceKey("2001:0db8:0000:0000:0000:0000:0000:0001")).toBe("2001:db8:0:0::/64");
  });

  it("IPv6 の形で書いた IPv4 のアドレスは、IPv4 にする(先頭の64ビットにすると、全部が1つの送り元になるため)", () => {
    expect(sourceKey("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(sourceKey("::FFFF:203.0.113.9")).toBe("203.0.113.9");
  });

  it("IPv6 で、後ろに IPv4 の形を含むアドレスも、先頭の64ビットにする", () => {
    expect(sourceKey("2001:db8:1:2:3:4:203.0.113.9")).toBe("2001:db8:1:2::/64");
    expect(sourceKey("2001:db8:1:2::ffff:203.0.113.9")).toBe("2001:db8:1:2::/64");
  });

  it("付いていなければ、1つの送り元にする", () => {
    expect(sourceKey(undefined)).toBe("unknown");
    expect(sourceKey("")).toBe("unknown");
  });

  it("どの送り元も、全体の key とは重ならない", () => {
    expect(["203.0.113.9", "::1", undefined].map(sourceKey)).not.toContain(ALL_SOURCES);
  });
});
