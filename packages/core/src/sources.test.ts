import { describe, expect, it } from "vitest";
import { detectApplyMethod, detectSource } from "./sources";
import { canTransition } from "./status";
import { ProfileSchema } from "./schemas";

describe("detectSource", () => {
  it("recognizes job boards by hostname", () => {
    expect(detectSource("https://www.linkedin.com/jobs/view/123")).toBe("linkedin");
    expect(detectSource("https://www.naukri.com/job-listings-x")).toBe("naukri");
    expect(detectSource("https://boards.greenhouse.io/acme/jobs/1")).toBe("greenhouse");
    expect(detectSource("https://jobs.lever.co/acme/abc")).toBe("lever");
    expect(detectSource("https://acme.wd5.myworkdayjobs.com/x")).toBe("workday");
    expect(detectSource("https://careers.acme.com/1")).toBe("other");
  });

  it("is not fooled by look-alike domains", () => {
    expect(detectSource("https://linkedin.com.evil.io/jobs")).toBe("other");
    expect(detectSource("https://notlinkedin.com/jobs")).toBe("other");
  });

  it("handles missing or malformed URLs", () => {
    expect(detectSource(undefined)).toBe("manual");
    expect(detectSource("not a url")).toBe("manual");
  });
});

describe("detectApplyMethod", () => {
  it("prefers email, then extension-supported boards", () => {
    expect(detectApplyMethod({ applyEmail: "hr@acme.com", applyUrl: "https://jobs.lever.co/x" })).toBe("email");
    expect(detectApplyMethod({ applyUrl: "https://jobs.lever.co/x" })).toBe("extension");
    expect(detectApplyMethod({ applyUrl: "https://careers.acme.com" })).toBe("external");
  });
});

describe("status transitions", () => {
  it("requires approval before submission", () => {
    expect(canTransition("queued", "submitting")).toBe(false);
    expect(canTransition("queued", "approved")).toBe(true);
    expect(canTransition("approved", "submitting")).toBe(true);
  });
});

describe("ProfileSchema", () => {
  it("fills defaults and rejects bad dates", () => {
    const p = ProfileSchema.parse({ fullName: "A", email: "a@b.co" });
    expect(p.preferences.remote).toBe("any");
    expect(() =>
      ProfileSchema.parse({ fullName: "A", email: "a@b.co", experience: [{ id: "1", company: "X", title: "Y", start: "2020-13", end: null, bullets: [] }] }),
    ).toThrow();
  });
});

describe("URL safety", () => {
  it("only accepts http(s) URLs", async () => {
    const { JobSchema } = await import("./schemas");
    const base = { source: "manual", company: "A", title: "B", description: "x".repeat(40) };
    expect(JobSchema.safeParse({ ...base, applyUrl: "https://jobs.lever.co/a" }).success).toBe(true);
    expect(JobSchema.safeParse({ ...base, applyUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(JobSchema.safeParse({ ...base, applyUrl: "data:text/html,hi" }).success).toBe(false);
  });
});
