import { describe, expect, it } from "vitest";
import {
  mergeImportedProfile,
  normalizeImportedResume,
  normalizeUrl,
  normalizeYearMonth,
  type ResumeExtract,
} from "./resume-import";
import { ProfileSchema } from "./schemas";

const empty: ResumeExtract = {
  fullName: "", headline: "", email: "", phone: "", location: "", summary: "",
  skills: [], links: [], experience: [], projects: [], education: [], certifications: [],
};

let n = 0;
const id = () => `id${n++}`;

describe("normalizeYearMonth", () => {
  it("handles the date formats resumes use", () => {
    expect(normalizeYearMonth("Jan 2021")).toBe("2021-01");
    expect(normalizeYearMonth("September 2019")).toBe("2019-09");
    expect(normalizeYearMonth("Sept. 2019")).toBe("2019-09");
    expect(normalizeYearMonth("Mar'22")).toBe("2022-03");
    expect(normalizeYearMonth("03/2020")).toBe("2020-03");
    expect(normalizeYearMonth("2020-3")).toBe("2020-03");
    expect(normalizeYearMonth("2020-03-15")).toBe("2020-03");
    expect(normalizeYearMonth("2018")).toBe("2018");
    expect(normalizeYearMonth("Present")).toBe("present");
    expect(normalizeYearMonth("till date")).toBe("present");
  });

  it("returns undefined for things it can't read", () => {
    expect(normalizeYearMonth("")).toBeUndefined();
    expect(normalizeYearMonth("sometime")).toBeUndefined();
    expect(normalizeYearMonth("Foo 2020")).toBeUndefined();
  });
});

describe("normalizeUrl", () => {
  it("adds https to bare domains and rejects other schemes", () => {
    expect(normalizeUrl("linkedin.com/in/asha")).toBe("https://linkedin.com/in/asha");
    expect(normalizeUrl("http://example.com")).toBe("http://example.com");
    expect(normalizeUrl("javascript:alert(1)")).toBeUndefined();
    expect(normalizeUrl("not a url")).toBeUndefined();
    expect(normalizeUrl("")).toBeUndefined();
  });
});

describe("normalizeImportedResume", () => {
  const raw: ResumeExtract = {
    ...empty,
    fullName: "  Asha   Rao ",
    email: "asha@example.com",
    phone: "+91 98765 43210",
    skills: ["TypeScript", "typescript", " React ", ""],
    links: [
      { label: "", url: "linkedin.com/in/asha" },
      { label: "Portfolio", url: "javascript:alert(1)" },
      { label: "", url: "https://github.com/asha" },
    ],
    experience: [
      {
        company: "Acme", title: "Engineer", location: "Pune", start: "Jan 2021", end: "Present", current: false,
        bullets: ["• Cut build time by 40%", "• Cut build time by 40%", ""], skills: ["React"],
      },
      { company: "Beta", title: "Intern", location: "", start: "06/2019", end: "Dec 2019", current: false, bullets: [], skills: [] },
      { company: "NoDate", title: "Dev", location: "", start: "", end: "", current: false, bullets: [], skills: [] },
    ],
    education: [{ institution: "IIT", degree: "B.Tech", field: "CS", start: "2015", end: "2019", grade: "8.6 CGPA" }],
    certifications: [{ name: "AWS SAA", issuer: "AWS", date: "Aug 2022" }],
    projects: [{ name: "JobPilot", url: "jobpilot.dev", bullets: ["Built it"], skills: [] }],
  };

  it("produces a profile that passes the profile schema", () => {
    const p = normalizeImportedResume(raw, {}, id);
    expect(ProfileSchema.safeParse(p).success).toBe(true);
    expect(p.fullName).toBe("Asha Rao");
    expect(p.skills).toEqual(["TypeScript", "React"]);
    expect(p.links).toEqual([
      { label: "LinkedIn", url: "https://linkedin.com/in/asha" },
      { label: "GitHub", url: "https://github.com/asha" },
    ]);
    expect(p.experience).toHaveLength(2); // the role with no start date is dropped
    expect(p.experience?.[0]).toMatchObject({ start: "2021-01", end: null, bullets: ["Cut build time by 40%"] });
    expect(p.experience?.[1]).toMatchObject({ start: "2019-06", end: "2019-12" });
    expect(p.certifications?.[0]?.date).toBe("2022-08");
    expect(p.projects?.[0]?.url).toBe("https://jobpilot.dev");
  });

  it("falls back to the account's name and email when the resume lacks them", () => {
    const p = normalizeImportedResume({ ...empty, email: "not-an-email" }, { fullName: "Asha", email: "a@b.co" }, id);
    expect(p.fullName).toBe("Asha");
    expect(p.email).toBe("a@b.co");
    expect(ProfileSchema.safeParse(p).success).toBe(true);
  });

  it("caps oversized fields instead of failing", () => {
    const p = normalizeImportedResume(
      { ...empty, fullName: "x".repeat(500), email: "a@b.co", skills: Array.from({ length: 300 }, (_, i) => `s${i}`) },
      {},
      id,
    );
    expect(p.fullName).toHaveLength(200);
    expect(p.skills).toHaveLength(150);
    expect(ProfileSchema.safeParse(p).success).toBe(true);
  });
});

describe("mergeImportedProfile", () => {
  it("fills gaps and appends new entries without overwriting", () => {
    const current = {
      fullName: "Asha Rao", email: "asha@example.com", summary: "Mine", skills: ["Go"],
      experience: [{ id: "a", company: "Acme", title: "Engineer", start: "2021-01", end: null, bullets: ["Mine"] }],
    };
    const imported = normalizeImportedResume(
      {
        ...empty, fullName: "Other", email: "x@y.co", summary: "Theirs", phone: "123", skills: ["go", "Rust"],
        experience: [
          { company: "ACME", title: "engineer", location: "", start: "2021-01", end: "", current: true, bullets: ["Theirs"], skills: [] },
          { company: "Beta", title: "Intern", location: "", start: "2019", end: "2019", current: false, bullets: [], skills: [] },
        ],
      },
      {},
      id,
    );
    const merged = mergeImportedProfile(current, imported);
    expect(merged.fullName).toBe("Asha Rao");
    expect(merged.summary).toBe("Mine");
    expect(merged.phone).toBe("123");
    expect(merged.skills).toEqual(["Go", "Rust"]);
    expect(merged.experience?.map((e) => e.company)).toEqual(["Acme", "Beta"]);
    expect(merged.experience?.[0]?.bullets).toEqual(["Mine"]);
  });
});
