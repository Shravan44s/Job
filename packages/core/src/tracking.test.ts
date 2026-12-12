import { describe, expect, it } from "vitest";
import {
  buildIcs,
  followUpState,
  funnelBy,
  funnelTotal,
  inWeek,
  InterviewInputSchema,
  rejectionInsights,
  resumeVersionLabel,
  roleFamily,
  weekStart,
  type AnalyticsRecord,
  type RejectionRecord,
} from "./tracking";

const NOW = new Date("2026-12-12T10:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const daysAhead = (n: number) => daysAgo(-n);

describe("followUpState", () => {
  it("is quiet in the first week", () => {
    const s = followUpState({ status: "applied", appliedAt: daysAgo(3), events: [] }, NOW);
    expect(s).toMatchObject({ followUpDue: false, ghosted: false, daysQuiet: 3 });
    expect(s.followUpDueAt).toBe(daysAhead(4));
  });

  it("is due 7 days after applying", () => {
    const s = followUpState({ status: "applied", appliedAt: daysAgo(8), events: [] }, NOW);
    expect(s.followUpDue).toBe(true);
  });

  it("waits another week after a follow-up, and stops after two", () => {
    const one = followUpState(
      { status: "applied", appliedAt: daysAgo(10), events: [{ kind: "follow_up", occurredAt: daysAgo(2) }] },
      NOW,
    );
    expect(one).toMatchObject({ followUpDue: false, followUps: 1 });
    const two = followUpState(
      {
        status: "applied",
        appliedAt: daysAgo(20),
        events: [
          { kind: "follow_up", occurredAt: daysAgo(12) },
          { kind: "follow_up", occurredAt: daysAgo(4) },
        ],
      },
      NOW,
    );
    expect(two).toMatchObject({ followUpDue: false, followUpDueAt: null, followUps: 2 });
  });

  it("marks ghosted after 21 quiet days, even with follow-ups", () => {
    const s = followUpState(
      { status: "applied", appliedAt: daysAgo(25), events: [{ kind: "follow_up", occurredAt: daysAgo(15) }] },
      NOW,
    );
    expect(s).toMatchObject({ ghosted: true, followUpDue: false, daysQuiet: 25 });
  });

  it("a reply or a status change resets the clock", () => {
    const s = followUpState(
      { status: "applied", appliedAt: daysAgo(30), events: [{ kind: "response", occurredAt: daysAgo(5) }] },
      NOW,
    );
    expect(s).toMatchObject({ ghosted: false, daysQuiet: 5 });
  });

  it("never ghosts with an interview coming up, or closed applications", () => {
    expect(
      followUpState({ status: "interview", appliedAt: daysAgo(40), events: [], interviewTimes: [daysAhead(2)] }, NOW).ghosted,
    ).toBe(false);
    expect(followUpState({ status: "rejected", appliedAt: daysAgo(40), events: [] }, NOW).ghosted).toBe(false);
    expect(followUpState({ status: "offer", appliedAt: daysAgo(40), events: [] }, NOW).followUpDue).toBe(false);
  });

  it("counts past interviews as activity", () => {
    const s = followUpState({ status: "interview", appliedAt: daysAgo(40), events: [], interviewTimes: [daysAgo(10)] }, NOW);
    expect(s).toMatchObject({ ghosted: false, daysQuiet: 10, followUpDue: true });
  });
});

describe("roleFamily", () => {
  it.each([
    ["Senior Backend Engineer", "Backend"],
    ["Frontend Developer (React)", "Frontend"],
    ["Full Stack Engineer", "Full-stack"],
    ["Data Analyst", "Data"],
    ["ML Engineer", "Machine learning / AI"],
    ["React Native Developer", "Mobile"],
    ["SDE II", "Software engineering"],
    ["Site Reliability Engineer", "DevOps / SRE / Cloud"],
    ["Engineering Manager", "Engineering manager"],
    ["Chef", "Other"],
  ])("%s → %s", (title, family) => expect(roleFamily(title)).toBe(family));
});

describe("resumeVersionLabel", () => {
  it("buckets by kind and ATS score", () => {
    expect(resumeVersionLabel(null)).toBe("No resume");
    expect(resumeVersionLabel({ kind: "base", atsScore: 90 })).toBe("Base resume");
    expect(resumeVersionLabel({ kind: "tailored", atsScore: 85 })).toBe("Tailored · ATS 80+");
    expect(resumeVersionLabel({ kind: "tailored", atsScore: 65 })).toBe("Tailored · ATS 60–79");
    expect(resumeVersionLabel({ kind: "tailored", atsScore: 40 })).toBe("Tailored · ATS under 60");
  });
});

describe("funnel analytics", () => {
  const rec = (over: Partial<AnalyticsRecord>): AnalyticsRecord => ({
    status: "applied",
    reached: ["applied"],
    source: "LinkedIn",
    resumeVersion: "Tailored · ATS 80+",
    role: "Backend",
    ghosted: false,
    ...over,
  });
  const records = [
    rec({}),
    rec({ status: "interview", reached: ["applied", "interview"] }),
    rec({ status: "rejected", reached: ["applied", "interview", "rejected"], source: "Greenhouse" }),
    rec({ status: "rejected", reached: ["applied", "rejected"], rejectionReason: "no_response", source: "Greenhouse" }),
    rec({ status: "offer", reached: ["applied", "interview", "offer"], source: "Greenhouse" }),
    rec({ status: "queued", reached: ["queued"] }), // never submitted: excluded
  ];

  it("computes overall rates from submitted applications only", () => {
    expect(funnelTotal(records)).toEqual({
      key: "All",
      applied: 5,
      responded: 3,
      interviews: 3,
      offers: 1,
      responseRate: 60,
      interviewRate: 60,
    });
  });

  it("breaks down by source, largest first", () => {
    const rows = funnelBy(records, "source");
    expect(rows.map((r) => [r.key, r.applied, r.interviewRate])).toEqual([
      ["Greenhouse", 3, 67],
      ["LinkedIn", 2, 50],
    ]);
  });
});

describe("rejectionInsights", () => {
  const r = (stage: RejectionRecord["stage"], reason: RejectionRecord["reason"], role = "Backend"): RejectionRecord => ({
    stage,
    reason,
    role,
    source: "LinkedIn",
  });

  it("needs a few rejections before giving tips", () => {
    expect(rejectionInsights([r("application", "unknown")]).tips).toEqual([]);
  });

  it("spots where and why rejections cluster", () => {
    const out = rejectionInsights([
      r("application", "skills_gap"),
      r("application", "skills_gap"),
      r("application", "unknown"),
      r("technical", "skills_gap", "Data"),
    ]);
    expect(out.byStage[0]).toEqual({ key: "application", count: 3 });
    expect(out.byReason[0]).toEqual({ key: "skills_gap", count: 3 });
    expect(out.tips.join(" ")).toMatch(/before anyone talks to you/);
    expect(out.tips.join(" ")).toMatch(/Skills gaps/);
    expect(out.tips.join(" ")).toMatch(/Most rejections are for Backend roles/);
  });
});

describe("weeks", () => {
  it("starts weeks on Monday in IST", () => {
    expect(weekStart(new Date("2026-12-12T10:00:00Z"))).toBe("2026-12-07"); // Saturday
    expect(weekStart(new Date("2026-12-13T20:00:00Z"))).toBe("2026-12-14"); // Monday 01:30 IST
    expect(weekStart(new Date("2026-12-13T20:00:00Z"), "UTC")).toBe("2026-12-07"); // still Sunday in UTC
    expect(inWeek("2026-12-07T00:00:00+05:30", "2026-12-07")).toBe(true);
    expect(inWeek("2026-12-06T23:59:00+05:30", "2026-12-07")).toBe(false);
  });
});

describe("buildIcs", () => {
  it("emits events with prep reminders and escapes text", () => {
    const ics = buildIcs(
      [
        {
          id: "abc",
          title: "Acme, Inc — Technical round; 1",
          startsAt: "2026-12-15T05:30:00Z",
          durationMinutes: 45,
          location: "https://meet.example.com/x",
          description: "Bring:\nportfolio",
        },
      ],
      NOW,
    );
    expect(ics).toContain("DTSTART:20261215T053000Z\r\n");
    expect(ics).toContain("DTEND:20261215T061500Z\r\n");
    expect(ics).toContain("SUMMARY:Acme\\, Inc — Technical round\\; 1");
    expect(ics).toContain("DESCRIPTION:Bring:\\nportfolio");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics).toContain("TRIGGER:-PT1H");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it("folds long lines", () => {
    const ics = buildIcs([{ id: "x", title: "y".repeat(200), startsAt: NOW.toISOString(), durationMinutes: 30 }], NOW);
    expect(ics).toMatch(/\r\n y/);
  });
});

describe("InterviewInputSchema", () => {
  it("requires an offset datetime", () => {
    expect(InterviewInputSchema.safeParse({ round: "HR", startsAt: "2026-12-15T10:00:00+05:30" }).success).toBe(true);
    expect(InterviewInputSchema.safeParse({ round: "HR", startsAt: "tomorrow" }).success).toBe(false);
  });
});
