import type { ParsedJD } from "@jobpilot/core";
import { extractKeywords, findKnownSkills } from "./text";

const NICE_HEADER =
  /(nice[\s-]to[\s-]have|preferred|bonus|good[\s-]to[\s-]have|desirable|added advantage|is a plus|would be a plus)/i;
const MUST_HEADER =
  /(requirements|required|must[\s-]have|qualifications|what you('|’)ll need|what we('|’)re looking for|who you are|skills)/i;

/**
 * Split JD lines into "must" vs "nice" buckets by tracking which section header we're under.
 * Lines that themselves contain a nice-to-have marker are also treated as nice-to-have.
 */
function splitSections(jd: string): { must: string; nice: string } {
  let mode: "must" | "nice" = "must";
  const must: string[] = [];
  const nice: string[] = [];
  for (const line of jd.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const isHeader = trimmed.length < 80 && !/^[-•*]/.test(trimmed);
    if (isHeader && NICE_HEADER.test(trimmed)) mode = "nice";
    else if (isHeader && MUST_HEADER.test(trimmed)) mode = "must";
    if (mode === "nice" || NICE_HEADER.test(trimmed)) nice.push(trimmed);
    else must.push(trimmed);
  }
  return { must: must.join("\n"), nice: nice.join("\n") };
}

function detectMinYears(jd: string): number | undefined {
  const m = jd.match(/(\d{1,2})\s*\+?\s*(?:-|to)?\s*(?:\d{1,2}\s*)?(?:years?|yrs?)/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n >= 0 && n <= 40 ? n : undefined;
}

function detectSeniority(jd: string): ParsedJD["seniority"] {
  const head = jd.slice(0, 400).toLowerCase();
  if (/\bintern(ship)?\b/.test(head)) return "intern";
  if (/\b(lead|principal|staff|head of|architect)\b/.test(head)) return "lead";
  if (/\b(senior|sr\.?)\b/.test(head)) return "senior";
  if (/\b(junior|jr\.?|entry[\s-]level|fresher|graduate)\b/.test(head)) return "junior";
  if (/\b(mid[\s-]level|ii\b|sde[\s-]?2)\b/.test(head)) return "mid";
  return "unknown";
}

/** Deterministic JD parser. Used as fallback when AI is unavailable and to cross-check AI output. */
export function parseJobDescription(jd: string): ParsedJD {
  const { must, nice } = splitSections(jd);
  const mustHave = findKnownSkills(must);
  const niceToHave = findKnownSkills(nice).filter((s) => !mustHave.includes(s));
  return {
    mustHave,
    niceToHave,
    keywords: extractKeywords(jd),
    seniority: detectSeniority(jd),
    minYears: detectMinYears(jd),
  };
}
