import { describe, expect, it } from "vitest";
import { ProfileSchema, type Profile } from "@jobpilot/core";
import {
  AI_TAILOR_JSON_SCHEMA,
  aiTailor,
  applyDraft,
  buildTailorPrompt,
  parseJobDescription,
  profileToResume,
  validateTailoring,
  type AiTailorDraft,
  type TailorPrompt,
} from "./index";

const JD = `Senior Frontend Engineer at a payments company.
Requirements: React, TypeScript, Next.js, PostgreSQL. Payments experience.
Nice to have: Docker, GraphQL.`;

const profile: Profile = ProfileSchema.parse({
  fullName: "Asha Rao",
  email: "asha@example.com",
  summary: "Frontend engineer with 6 years building web apps for fintech.",
  skills: ["JavaScript", "React", "CSS"],
  experience: [
    {
      id: "e1",
      company: "PayCo",
      title: "Frontend Engineer",
      start: "2021-03",
      end: null,
      bullets: ["Mentored 3 junior developers", "Built payments checkout in React and TypeScript, raising conversion 12%"],
      skills: ["TypeScript", "Next.js", "PostgreSQL"],
    },
    {
      id: "e2",
      company: "WebShop",
      title: "Junior Developer",
      start: "2019-01",
      end: "2021-02",
      bullets: ["Maintained the storefront in jQuery"],
      skills: ["jQuery"],
    },
  ],
  projects: [
    { id: "p1", name: "Recipe app", bullets: ["Hobby app with Flutter"], skills: ["Flutter"] },
    { id: "p2", name: "API toolkit", bullets: ["REST API client used by 200 developers"], skills: ["REST", "Docker"] },
  ],
  education: [{ id: "ed1", institution: "VIT", degree: "B.Tech", field: "Computer Science" }],
});
const jd = parseJobDescription(JD);

const goodDraft: AiTailorDraft = {
  summary: "Frontend engineer with 6 years in fintech, shipping payments products in React, TypeScript and Next.js.",
  skills: ["React", "TypeScript", "Next.js", "PostgreSQL", "Docker", "JavaScript", "CSS"],
  experience: [
    {
      id: "e1",
      bullets: ["Raised checkout conversion 12% by building the payments flow in React and TypeScript", "Mentored 3 junior developers"],
    },
  ],
  projects: [{ id: "p2", bullets: ["Built a REST API client adopted by 200 developers"] }],
};

describe("applyDraft", () => {
  it("takes identity, employers, titles and dates from the profile, not the draft", () => {
    const { content, issues } = applyDraft(profile, goodDraft);
    expect(issues).toEqual([]);
    expect(content.fullName).toBe("Asha Rao");
    expect(content.experience.map((e) => [e.id, e.company, e.title, e.start, e.end])).toEqual([
      ["e1", "PayCo", "Frontend Engineer", "2021-03", null],
      ["e2", "WebShop", "Junior Developer", "2019-01", "2021-02"],
    ]);
    // A role the draft skipped keeps its original bullets.
    expect(content.experience[1]!.bullets).toEqual(["Maintained the storefront in jQuery"]);
    expect(content.projects.map((p) => p.id)).toEqual(["p2"]);
    expect(content.education).toEqual(profileToResume(profile).education);
  });

  it("reports ids that are not in the profile", () => {
    const { issues } = applyDraft(profile, {
      ...goodDraft,
      experience: [{ id: "google", bullets: ["Led search ranking"] }],
      projects: [{ id: "p9", bullets: ["x"] }],
    });
    expect(issues.map((i) => i.message)).toEqual([
      'Experience id "google" is not in your profile',
      'Project id "p9" is not in your profile',
    ]);
  });
});

describe("validateTailoring on free text", () => {
  it("rejects skills mentioned in bullets or summary that the profile does not back", () => {
    const r = profileToResume(profile);
    r.experience[0]!.bullets[0] = "Mentored 3 junior developers on Kubernetes";
    r.summary = "Frontend engineer with 6 years of GraphQL";
    const msgs = validateTailoring(profile, r).issues.map((i) => i.message);
    expect(msgs).toContain('Mentions "kubernetes", which is not in your profile');
    expect(msgs).toContain('Mentions "graphql", which is not in your profile');
  });

  it("rejects numbers in the summary that are not in the profile", () => {
    const r = profileToResume(profile);
    r.summary = "Frontend engineer with 10 years building web apps for fintech.";
    const res = validateTailoring(profile, r);
    expect(res.ok).toBe(false);
    expect(res.issues[0]!.message).toMatch(/Number "10"/);
  });
});

describe("aiTailor", () => {
  it("returns a validated resume on the first good draft", async () => {
    const prompts: TailorPrompt[] = [];
    const res = await aiTailor({
      profile,
      jd,
      jobDescription: JD,
      complete: async (p) => {
        prompts.push(p);
        return goodDraft;
      },
    });
    expect(res.attempts).toBe(1);
    expect(res.validation).toEqual({ ok: true, issues: [] });
    expect(res.content!.experience[0]!.bullets[0]).toMatch(/^Raised checkout conversion 12%/);
    expect(prompts[0]!.user).toContain("<job_description>");
    expect(prompts[0]!.user).not.toContain("asha@example.com");
  });

  it("feeds validator issues back and accepts a corrected second draft", async () => {
    const bad: AiTailorDraft = {
      ...goodDraft,
      skills: [...goodDraft.skills, "Kubernetes"],
      experience: [{ id: "e1", bullets: ["Raised checkout conversion 25% with React"] }],
    };
    const prompts: TailorPrompt[] = [];
    const res = await aiTailor({
      profile,
      jd,
      jobDescription: JD,
      complete: async (p) => {
        prompts.push(p);
        return prompts.length === 1 ? bad : goodDraft;
      },
    });
    expect(res.attempts).toBe(2);
    expect(res.content).not.toBeNull();
    expect(prompts[1]!.user).toContain("<validator_feedback>");
    expect(prompts[1]!.user).toMatch(/Kubernetes/);
    expect(prompts[1]!.user).toMatch(/Metric "25%"/);
  });

  it("gives up after the last attempt and returns the issues", async () => {
    const res = await aiTailor({
      profile,
      jd,
      jobDescription: JD,
      maxAttempts: 2,
      complete: async () => ({ ...goodDraft, experience: [{ id: "e1", bullets: ["Grew revenue 3x"] }] }),
    });
    expect(res.content).toBeNull();
    expect(res.validation.ok).toBe(false);
    expect(res.validation.issues.some((i) => i.message.includes('"3x"'))).toBe(true);
  });

  it("treats malformed output as a failed attempt", async () => {
    const res = await aiTailor({ profile, jd, jobDescription: JD, maxAttempts: 1, complete: async () => ({ nope: true }) });
    expect(res.content).toBeNull();
    expect(res.validation.issues[0]!.message).toMatch(/JSON shape/);
  });
});

describe("prompt", () => {
  it("includes feedback only when given and keeps the schema strict", () => {
    expect(buildTailorPrompt(profile, jd, JD).user).not.toContain("validator_feedback");
    expect(AI_TAILOR_JSON_SCHEMA.additionalProperties).toBe(false);
    expect(AI_TAILOR_JSON_SCHEMA.required).toEqual(["summary", "skills", "experience", "projects"]);
  });
});
