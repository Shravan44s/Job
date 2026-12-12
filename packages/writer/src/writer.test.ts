import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { ProfileSchema, type Profile } from "@jobpilot/core";
import {
  buildInterviewPrep,
  checkGrounding,
  draftCoverLetter,
  draftReferralRequest,
  draftScreeningAnswer,
  experienceYears,
  practiceTurn,
  profileFacts,
  rewriteLinkedIn,
  type InterviewPrep,
  type StructuredLlm,
  type StructuredRequest,
} from "./index";

const NOW = new Date("2026-12-01T00:00:00Z");

const profile: Profile = ProfileSchema.parse({
  fullName: "Asha Rao",
  email: "asha@example.com",
  summary: "Frontend engineer building fast, accessible web apps for payments products.",
  skills: ["JavaScript", "React", "CSS"],
  experience: [
    {
      id: "e1",
      company: "PayCo",
      title: "Frontend Engineer",
      start: "2021-03",
      end: null,
      bullets: [
        "Built payments checkout in React and TypeScript, raising conversion 12%",
        "Migrated the dashboard to Next.js, cutting load time by 40%",
      ],
      skills: ["TypeScript", "Next.js"],
    },
    {
      id: "e2",
      company: "ShopKart",
      title: "Web Developer",
      start: "2019-06",
      end: "2021-02",
      bullets: ["Maintained the storefront for 50k daily users"],
      skills: [],
    },
  ],
  projects: [{ id: "p1", name: "API toolkit", bullets: ["REST API client used by 200 developers"], skills: ["Docker"] }],
  preferences: { noticePeriodDays: 30, minSalary: 2400000 },
});

const job = {
  company: "FinFlow",
  title: "Senior Frontend Engineer",
  location: "Bengaluru",
  description: "We need 8+ years of React and Kubernetes experience to build our payments platform.",
};

/** A fake model that replays canned outputs and records the requests it got. */
function fakeLlm(outputs: unknown[]) {
  const calls: StructuredRequest<z.ZodType>[] = [];
  const llm: StructuredLlm = async (req) => {
    calls.push(req);
    const next = outputs.shift();
    if (next === undefined) throw new Error("no more canned outputs");
    return req.schema.parse(next);
  };
  return { llm, calls };
}

describe("profile facts", () => {
  it("lists ids, bullets, preferences and computed experience", () => {
    const text = profileFacts(profile);
    expect(text).toContain("[e1] Frontend Engineer at PayCo (2021-03 to present)");
    expect(text).toContain("notice period: 30 days");
    expect(experienceYears(profile, NOW)).toBe(7);
  });
});

describe("checkGrounding", () => {
  it("accepts numbers and skills from the profile", () => {
    const r = checkGrounding("Over 7 years I raised conversion 12% with React and Next.js.", profile, { now: NOW });
    expect(r).toEqual({ ok: true, issues: [] });
  });

  it("flags invented metrics and unbacked skills", () => {
    const r = checkGrounding("I have 8 years of Kubernetes and cut costs by 30%.", profile, { now: NOW });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.value).sort()).toEqual(["30%", "8", "kubernetes"].sort());
  });

  it("ignores bracketed placeholders", () => {
    expect(checkGrounding("My expected CTC is [your expected CTC, e.g. 30 LPA].", profile).ok).toBe(true);
  });
});

describe("draftCoverLetter", () => {
  it("retries with the fact-check issues and returns the clean draft", async () => {
    const { llm, calls } = fakeLlm([
      { letter: "Dear Hiring Manager,\nWith 8 years of Kubernetes, I..." },
      { letter: "Dear Hiring Manager,\nAt PayCo I raised checkout conversion 12% in React.\n\nAsha Rao" },
    ]);
    const res = await draftCoverLetter(llm, { profile, job, now: NOW });
    expect(res.attempts).toBe(2);
    expect(res.grounding.ok).toBe(true);
    expect(calls[1]!.prompt).toContain("failed the fact check");
    expect(calls[1]!.prompt).toContain("kubernetes");
    expect(calls[0]!.prompt).toContain("<job_description>");
  });

  it("returns the second draft with its issues when it still fails", async () => {
    const { llm } = fakeLlm([{ letter: "I bring 9 years." }, { letter: "I bring 9 years." }]);
    const res = await draftCoverLetter(llm, { profile, job, now: NOW });
    expect(res.attempts).toBe(2);
    expect(res.grounding.ok).toBe(false);
  });
});

describe("draftScreeningAnswer", () => {
  it("collects placeholders and trusts facts from saved answers", async () => {
    const { llm } = fakeLlm([
      { answer: "My notice period is 30 days. I am authorised to work in [country]. I led 6 hires.", needsInput: [] },
    ]);
    const res = await draftScreeningAnswer(llm, {
      profile,
      question: "Notice period and work authorisation?",
      bank: [{ question: "Hiring experience?", answer: "I led 6 hires at PayCo." }],
      now: NOW,
    });
    expect(res.grounding.ok).toBe(true);
    expect(res.output.needsInput).toEqual(["country"]);
  });
});

describe("draftReferralRequest", () => {
  it("drops the subject and enforces the LinkedIn note limit", async () => {
    const long = "Hi Priya, ".concat("I would love a referral. ".repeat(30));
    const { llm } = fakeLlm([{ subject: "Referral?", message: long }]);
    const res = await draftReferralRequest(llm, {
      profile,
      job,
      contact: { name: "Priya", relationship: "former colleague", company: "FinFlow" },
      channel: "linkedin_note",
      now: NOW,
    });
    expect(res.output.subject).toBe("");
    expect(res.output.message.length).toBeLessThanOrEqual(300);
  });
});

describe("buildInterviewPrep", () => {
  const prep = (sourceId: string, result: string): InterviewPrep => ({
    questions: [{ question: "Tell me about a checkout you built", category: "behavioral", why: "payments", tip: "Use PayCo" }],
    stories: [
      { title: "Checkout", sourceId, situation: "PayCo checkout", task: "Improve conversion", action: "Rebuilt in React", result, useFor: ["impact"] },
    ],
    companyBrief: { summary: "Payments platform", priorities: ["React"], talkingPoints: ["React checkout at PayCo"], gaps: ["Kubernetes"], questionsToAsk: ["Team size?"] },
  });

  it("checks stories against the profile and their source entry", async () => {
    const { llm } = fakeLlm([prep("e9", "Conversion up 25%"), prep("e1", "Conversion up 12%")]);
    const res = await buildInterviewPrep(llm, { profile, job, now: NOW });
    expect(res.attempts).toBe(2);
    expect(res.grounding.ok).toBe(true);
  });
});

describe("practiceTurn", () => {
  it("clamps the score and passes the transcript", async () => {
    const { llm, calls } = fakeLlm([
      { feedback: { score: 9, strengths: ["clear"], improve: [] }, nextQuestion: "Why FinFlow?", done: false },
    ]);
    const res = await practiceTurn(llm, {
      profile,
      job,
      transcript: [
        { role: "interviewer", text: "Tell me about yourself." },
        { role: "candidate", text: "I build checkouts." },
      ],
    });
    expect(res.feedback?.score).toBe(5);
    expect(calls[0]!.prompt).toContain("<candidate>\nI build checkouts.\n</candidate>");
  });
});

describe("rewriteLinkedIn", () => {
  it("keeps three headlines within LinkedIn's limit", async () => {
    const { llm } = fakeLlm([
      { headlines: ["Frontend Engineer | React".padEnd(400, "x"), "Frontend Engineer at PayCo", "Web developer", "Payments UI engineer"], about: "I build React apps at PayCo." },
    ]);
    const res = await rewriteLinkedIn(llm, { profile, targetRoles: ["Senior Frontend Engineer"], now: NOW });
    expect(res.output.headlines).toHaveLength(3);
    expect(res.output.headlines[0]!.length).toBeLessThanOrEqual(220);
    expect(res.grounding.ok).toBe(true);
  });
});
