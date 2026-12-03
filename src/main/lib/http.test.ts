import { describe, expect, it } from "vite-plus/test";

import { parseHttpUrl } from "./http";

describe("parseHttpUrl", () => {
  it("allows http and https URLs and blocks dangerous schemes", () => {
    const parse = (raw: string) => parseHttpUrl(raw, { allowQueryOrHash: true })?.href ?? null;
    expect(parse("https://example.com/docs?q=1")).toBe("https://example.com/docs?q=1");
    expect(parse("http://localhost:3000")).toBe("http://localhost:3000/");
    expect(parse("https://user:pass@example.com/")).toBeNull();
    expect(parse("javascript:alert(1)")).toBeNull();
    expect(parse("file:///etc/passwd")).toBeNull();
    expect(parse("data:text/html,hi")).toBeNull();
  });
});
