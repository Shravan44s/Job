import { describe, expect, it } from "vitest";
import { ProfileSchema, type Profile } from "@jobpilot/core";
import {
  extractKeywords,
  findKnownSkills,
  heuristicTailor,
  mentionsSkill,
  parseJobDescription,
  profileToResume,
  scoreResume,
  validateTailoring,
} from "./index";

const JD = `Senior Frontend Engineer
We are a fintech company building payments infrastructure.

Requirements:
- 5+ years of experience with React and TypeScript
- Strong knowledge of Next.js and REST APIs
- Experience with PostgreSQL
- Payments domain experience; payments compliance awareness

Nice to have:
- GraphQL
- AWS and Docker
`;

const profile: Profile = ProfileSchema.parse({
  fullName: "Asha Rao",
  email: "asha@example.com",
  phone: "+91 90000 00000",
  summary: "Frontend engineer with 6 years building fast, accessible web apps for fintech and payments products.",
  skills: ["JavaScript", "ReactJS", "CSS", "Jest", "Python", "Figma"],
  experience: [
    {
      id: "e1",
      company: "PayCo",
      title: "Frontend Engineer",
      start: "2021-03",
      end: null,
      bullets: [
        "Mentored 3 junior developers",
        "Built payments checkout in React and TypeScript, raising conversion 12%",
        "Migrated the dashboard to Next.js, cutting load time by 40%",
      ],
      skills: ["TypeScript", "Next.js", "PostgreSQL"],
    },
  ],
  projects: [
    { id: "p1", name: "Recipe app", bullets: ["Hobby app with Flutter"], skills: ["Flutter"] },
    { id: "p2", name: "API toolkit", bullets: ["REST API client used by 200 developers"], skills: ["REST", "Docker"] },
  ],
  education: [{ id: "ed1", institution: "VIT", degree: "B.Tech", field: "Computer Science" }],
});

describe("skill matching", () => {
  it("matches aliases and special characters with word boundaries", () => {
    expect(mentionsSkill("Built with ReactJS", "react")).toBe(true);
    expect(mentionsSkill("Node.js services", "node.js")).toBe(true);
    expect(mentionsSkill("C++ and C# experience", "c++")).toBe(true);
    expect(mentionsSkill("C++ and C# experience", "c#")).toBe(true);
    expect(mentionsSkill("reactive programming", "react")).toBe(false);
    expect(mentionsSkill("javascript", "java")).toBe(false);
  });

  it("does not treat common words as Go / C / R", () => {
    expect(findKnownSkills("We go above and beyond. Plan-C. R&D team.")).not.toEqual(
      expect.arrayContaining(["go"]),
    );
    expect(mentionsSkill("Services written in Go and Python", "go")).toBe(true);
    expect(mentionsSkill("We go above and beyond", "go")).toBe(false);
  });
});

describe("parseJobDescription", () => {
  const parsed = parseJobDescription(JD);

  it("splits must-have and nice-to-have skills", () => {
    expect(parsed.mustHave).toEqual(expect.arrayContaining(["react", "typescript", "next.js", "rest", "postgresql"]));
    expect(parsed.niceToHave).toEqual(expect.arrayContaining(["graphql", "aws", "docker"]));
    expect(parsed.mustHave).not.toContain("graphql");
  });

  it("detects seniority and years", () => {
    expect(parsed.seniority).toBe("senior");
    expect(parsed.minYears).toBe(5);
  });

  it("extracts repeated domain keywords", () => {
    expect(extractKeywords(JD)).toContain("payments");
  });
});

describe("tailoring", () => {
  const jd = parseJobDescription(JD);

  it("heuristic tailoring raises the ATS score", () => {
    const before = scoreResume(profileToResume(profile), jd);
    const after = scoreResume(heuristicTailor(profile, jd), jd);
    expect(after.score).toBeGreaterThan(before.score);
    expect(after.missingMustHave.length).toBeLessThan(before.missingMustHave.length);
  });

  it("puts the most relevant bullet first and keeps all bullets", () => {
    const t = heuristicTailor(profile, jd);
    expect(t.experience[0]!.bullets[0]).toMatch(/React and TypeScript/);
    expect(t.experience[0]!.bullets).toHaveLength(3);
    expect(t.projects[0]!.id).toBe("p2");
  });

  it("heuristic output always passes the fact validator", () => {
    expect(validateTailoring(profile, heuristicTailor(profile, jd))).toEqual({ ok: true, issues: [] });
  });
});

describe("validateTailoring", () => {
  const base = profileToResume(profile);

  it("rejects invented skills, metrics, titles and employers", () => {
    const bad = structuredClone(base);
    bad.skills.push("Kubernetes");
    bad.experience[0]!.title = "Senior Frontend Engineer";
    bad.experience[0]!.bullets[0] = "Mentored 8 junior developers";
    bad.experience.push({ ...bad.experience[0]!, id: "fake", company: "Google" });

    const res = validateTailoring(profile, bad);
    expect(res.ok).toBe(false);
    const msgs = res.issues.map((i) => i.message).join("\n");
    expect(msgs).toMatch(/Kubernetes/);
    expect(msgs).toMatch(/title was changed/);
    expect(msgs).toMatch(/Metric "8"/);
    expect(msgs).toMatch(/Google/);
  });

  it("allows rewording that keeps the original numbers", () => {
    const ok = structuredClone(base);
    ok.experience[0]!.bullets[2] = "Cut dashboard load time by 40% by migrating to Next.js";
    expect(validateTailoring(profile, ok).ok).toBe(true);
  });
});

describe("scoreResume", () => {
  it("warns about missing sections and returns a bounded score", () => {
    const r = scoreResume(
      { fullName: "X", contact: { email: "x@y.com", links: [] }, skills: [], experience: [], projects: [], education: [], certifications: [] },
      parseJobDescription(JD),
    );
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThan(40);
    expect(r.warnings.join(" ")).toMatch(/Education/);
  });
});
