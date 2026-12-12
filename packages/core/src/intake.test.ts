import { describe, expect, it } from "vitest";
import { htmlToText, normalizePosting, parsePostingUrl, postingApiUrl } from "./import";
import { assessPosting } from "./ghost";
import { triageJob } from "./triage";
import { bestIndex, summarizeOffer } from "./offers";
import { annualize, formatMoney, formatSalaryRange } from "./salary";
import { JobSchema } from "./schemas";

const LEVER_ID = "5ac21346-8e0c-4494-8e7a-3eb92ff77902";
const ASHBY_ID = "b2c4b1d0-1111-4a2b-9c3d-0123456789ab";

describe("parsePostingUrl", () => {
  it("recognizes Greenhouse, Lever and Ashby posting links", () => {
    expect(parsePostingUrl("https://boards.greenhouse.io/acme/jobs/4012345")).toEqual({ ats: "greenhouse", board: "acme", id: "4012345" });
    expect(parsePostingUrl("https://job-boards.greenhouse.io/acme/jobs/4012345?gh_src=x")).toEqual({ ats: "greenhouse", board: "acme", id: "4012345" });
    expect(parsePostingUrl("https://boards.greenhouse.io/embed/job_app?for=acme&token=77")).toEqual({ ats: "greenhouse", board: "acme", id: "77" });
    expect(parsePostingUrl(`https://jobs.lever.co/acme/${LEVER_ID}/apply`)).toEqual({ ats: "lever", board: "acme", id: LEVER_ID });
    expect(parsePostingUrl(`https://jobs.eu.lever.co/acme/${LEVER_ID}`)).toMatchObject({ ats: "lever", region: "eu" });
    expect(parsePostingUrl(`https://jobs.ashbyhq.com/acme/${ASHBY_ID}/application`)).toEqual({ ats: "ashby", board: "acme", id: ASHBY_ID });
  });

  it("rejects other hosts, look-alikes and malformed ids", () => {
    expect(parsePostingUrl("https://www.linkedin.com/jobs/view/1")).toBeNull();
    expect(parsePostingUrl("https://boards.greenhouse.io.evil.com/acme/jobs/1")).toBeNull();
    expect(parsePostingUrl("https://boards.greenhouse.io/acme/jobs/../../x")).toBeNull();
    expect(parsePostingUrl("https://jobs.lever.co/acme/not-a-uuid")).toBeNull();
    expect(parsePostingUrl("javascript:alert(1)")).toBeNull();
    expect(parsePostingUrl("not a url")).toBeNull();
  });

  it("builds API urls only on the boards' own API hosts", () => {
    expect(postingApiUrl({ ats: "greenhouse", board: "acme", id: "1" })).toBe("https://boards-api.greenhouse.io/v1/boards/acme/jobs/1?pay_transparency=true");
    expect(postingApiUrl({ ats: "lever", board: "acme", id: LEVER_ID, region: "eu" })).toBe(`https://api.eu.lever.co/v0/postings/acme/${LEVER_ID}`);
    expect(postingApiUrl({ ats: "ashby", board: "acme", id: ASHBY_ID })).toBe("https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=true");
  });
});

describe("normalizePosting", () => {
  const long = "We are hiring. ".repeat(10);

  it("reads a Greenhouse posting, including its entity-escaped HTML and pay range", () => {
    const job = normalizePosting({ ats: "greenhouse", board: "acme", id: "1" }, {
      id: 1,
      title: "Backend Engineer",
      company_name: "Acme Corp",
      location: { name: "Bengaluru" },
      content: "&lt;p&gt;About &amp;amp; us&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Go&lt;/li&gt;&lt;li&gt;Postgres&lt;/li&gt;&lt;/ul&gt;",
      absolute_url: "https://boards.greenhouse.io/acme/jobs/1",
      first_published: "2026-10-01T10:00:00-04:00",
      pay_input_ranges: [{ min_cents: 12000000, max_cents: 15000000, currency_type: "usd" }],
    });
    expect(job).toMatchObject({
      source: "greenhouse",
      company: "Acme Corp",
      title: "Backend Engineer",
      location: "Bengaluru",
      postedAt: "2026-10-01T14:00:00.000Z",
      salary: { min: 120000, max: 150000, currency: "USD", period: "year" },
    });
    expect(job!.description).toBe("About & us\n\n• Go\n• Postgres");
  });

  it("reads a Lever posting with its lists and salary", () => {
    const job = normalizePosting({ ats: "lever", board: "acme-labs", id: LEVER_ID }, {
      id: LEVER_ID,
      text: "Data Engineer",
      categories: { location: "Remote, India" },
      descriptionPlain: long,
      lists: [{ text: "Requirements", content: "<li>Python</li><li>SQL</li>" }],
      additionalPlain: "Equal opportunity employer.",
      hostedUrl: `https://jobs.lever.co/acme-labs/${LEVER_ID}`,
      createdAt: Date.UTC(2026, 9, 1),
      salaryRange: { min: 2000000, max: 3000000, currency: "INR", interval: "per-year-salary" },
    });
    expect(job).toMatchObject({ company: "Acme Labs", location: "Remote, India", salary: { min: 2000000, max: 3000000, currency: "INR", period: "year" } });
    expect(job!.description).toContain("Requirements\n• Python\n• SQL");
    expect(job!.postedAt).toBe("2026-10-01T00:00:00.000Z");
  });

  it("finds the posting in an Ashby board", () => {
    const job = normalizePosting({ ats: "ashby", board: "acme", id: ASHBY_ID }, {
      jobs: [
        { id: "other", title: "Nope", descriptionPlain: long },
        {
          id: ASHBY_ID,
          title: "Product Designer",
          location: "Mumbai",
          isRemote: true,
          descriptionPlain: long,
          jobUrl: `https://jobs.ashbyhq.com/acme/${ASHBY_ID}`,
          publishedAt: "2026-11-20T00:00:00.000Z",
          compensation: { summaryComponents: [{ compensationType: "Salary", interval: "1 YEAR", currencyCode: "INR", minValue: 1800000, maxValue: 2400000 }] },
        },
      ],
    });
    expect(job).toMatchObject({ title: "Product Designer", location: "Mumbai (Remote)", salary: { min: 1800000, max: 2400000, period: "year" } });
    expect(normalizePosting({ ats: "ashby", board: "acme", id: LEVER_ID }, { jobs: [] })).toBeNull();
  });

  it("strips scripts and tags from HTML", () => {
    expect(htmlToText("<p>Hi<script>alert(1)</script></p><br>there &#39;you&#39;")).toBe("Hi\n\nthere 'you'");
  });
});

describe("assessPosting", () => {
  const now = new Date("2026-12-12T00:00:00Z");
  const good = `${"Build reliable services in TypeScript and Postgres. ".repeat(30)}`;

  it("passes a fresh, detailed posting with pay", () => {
    const r = assessPosting({ description: good, postedAt: "2026-12-01T00:00:00Z", salary: { min: 1, max: 2 }, applyUrl: "https://x.io", mustHaveCount: 4, now });
    expect(r.level).toBe("ok");
    expect(r.ageDays).toBe(11);
  });

  it("flags stale, reposted, vague postings", () => {
    const r = assessPosting({ description: "Join our talent pool for future opportunities.", postedAt: "2026-08-01T00:00:00Z", sameRoleCount: 1, mustHaveCount: 0, now });
    expect(r.level).toBe("suspicious");
    expect(r.signals.map((s) => s.code)).toEqual(expect.arrayContaining(["stale", "reposted", "no_salary", "short", "vague", "evergreen", "no_apply"]));
  });

  it("always flags fee requests as suspicious", () => {
    const r = assessPosting({ description: `${good} A refundable security deposit is required.`, salary: { min: 1 }, applyUrl: "https://x.io", now });
    expect(r.level).toBe("suspicious");
  });

  it("is cautious about a missing salary plus an old posting", () => {
    const r = assessPosting({ description: good, postedAt: "2026-11-01T00:00:00Z", applyEmail: "hr@gmail.com", mustHaveCount: 3, now });
    expect(r.level).toBe("caution");
  });
});

describe("triageJob", () => {
  it("recommends applying to strong, clean matches", () => {
    expect(triageJob({ atsScore: 82, missingMustHave: [], ghost: "ok" }).verdict).toBe("apply");
  });
  it("skips suspicious postings and weak matches", () => {
    expect(triageJob({ atsScore: 90, missingMustHave: [], ghost: "suspicious" }).verdict).toBe("skip");
    expect(triageJob({ atsScore: 50, missingMustHave: ["Go", "K8s"], ghost: "ok" }).verdict).toBe("skip");
  });
  it("penalizes pay below expectation", () => {
    const low = triageJob({ atsScore: 80, missingMustHave: [], ghost: "ok", salary: { max: 100000, period: "month", currency: "INR" }, minSalary: 2_000_000, minSalaryCurrency: "INR" });
    const ok = triageJob({ atsScore: 80, missingMustHave: [], ghost: "ok", salary: { max: 200000, period: "month", currency: "INR" }, minSalary: 2_000_000, minSalaryCurrency: "INR" });
    expect(low.rank).toBeLessThan(ok.rank);
    expect(low.reasons.join(" ")).toMatch(/below your expected/);
  });
  it("marks jobs without a tailored resume as unscored", () => {
    expect(triageJob({ atsScore: null, missingMustHave: [], ghost: "ok" }).verdict).toBe("unscored");
  });
});

describe("offers and salary", () => {
  it("breaks down an Indian CTC", () => {
    const s = summarizeOffer({
      base: 2_000_000, variable: 300_000, variablePayout: 80, joiningBonus: 200_000, equityAnnual: 0,
      employerPf: 96_000, gratuity: 38_000, insurance: 25_000, otherBenefits: 0,
    });
    expect(s.ctc).toBe(2_459_000);
    expect(s.annualCash).toBe(2_240_000);
    expect(s.firstYearValue).toBe(2_440_000);
    expect(s.monthlyInHandPreTax).toBe(158_667);
    expect(s.nonCashShare).toBeCloseTo(0.089, 2);
  });
  it("picks the best value", () => {
    expect(bestIndex([3, 9, 9, 1])).toBe(1);
  });
  it("formats and annualizes money", () => {
    expect(formatMoney(2_450_000)).toBe("₹24.5L");
    expect(formatMoney(12_000_000)).toBe("₹1.2Cr");
    expect(formatMoney(150_000, "USD")).toBe("$150k");
    expect(annualize(100_000, "month")).toBe(1_200_000);
    expect(formatSalaryRange({ min: 1_800_000, max: 2_400_000, currency: "INR", period: "year" })).toBe("₹18L–₹24L/yr");
  });
  it("validates salary fields on jobs", () => {
    const base = { source: "manual", company: "A", title: "B", description: "x".repeat(40) } as const;
    expect(JobSchema.safeParse({ ...base, salaryMin: 10, salaryMax: 5 }).success).toBe(false);
    expect(JobSchema.safeParse({ ...base, salaryMin: 5, salaryMax: 10, salaryCurrency: "INR", postedAt: "2026-10-01T00:00:00.000Z" }).success).toBe(true);
  });
});
